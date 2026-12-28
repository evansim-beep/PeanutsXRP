// Everything that talks to the XRP Ledger is in this file.
import { randomBytes } from "node:crypto";
import cc from "five-bells-condition";
import { Client, Wallet, unixTimeToRippleTime, xrpToDrops, type EscrowCancel, type EscrowCreate, type EscrowFinish } from "xrpl";

export const TESTNET = "wss://s.altnet.rippletest.net:51233";
export const explorerLink = (hash: string) => `https://testnet.xrpl.org/transactions/${hash}`;

const REPORT_AND_REVIEW_DAYS = 10; // 3 days to report a problem + 7 to review it
const refundDate = (deliveryDays: number) => new Date(Date.now() + (deliveryDays + REPORT_AND_REVIEW_DAYS) * 86_400_000);

/** A signed transaction. Nothing has been sent yet, but we already know its ID. */
export interface PreparedLock {
  blob: string;
  hash: string;
  lastLedger: number;
  sequence: number;
  releaseSecret: string;
  buyerAddress: string;
  refundableAfter: Date;
}

/** Same idea, for paying the supplier or refunding the buyer. */
export interface PreparedMove { blob: string; hash: string; lastLedger: number }

/** What we need to find an escrow again: whose it is, and its number. */
export interface EscrowRef { buyer_address: string; escrow_sequence: number; release_secret: string }

export type TxResult = "succeeded" | "failed" | "not yet";

export interface Ledger {
  prepareLock(deal: { supplier_address: string; amount_xrp: string; delivery_days: number }): Promise<PreparedLock>;
  preparePayout(escrow: EscrowRef): Promise<PreparedMove>;
  prepareRefund(escrow: EscrowRef): Promise<PreparedMove>;
  send(blob: string): Promise<void>;
  checkTransaction(hash: string, lastLedger: number): Promise<TxResult>;
}

const conditionFrom = (secret: string): string => cc.Fulfillment.fromBinary(Buffer.from(secret, "hex")).getConditionBinary().toString("hex").toUpperCase();

/** The escrow itself: how much, who can be paid, and when it can be refunded. */
export function buildEscrow(buyer: string, deal: { supplier_address: string; amount_xrp: string; delivery_days: number }, refundableAfter: Date) {
  // The money is locked with a puzzle (condition). Only its answer (fulfillment) releases it.
  const puzzle = new cc.PreimageSha256();
  puzzle.setPreimage(randomBytes(32));

  const tx: EscrowCreate = {
    TransactionType: "EscrowCreate",
    Account: buyer,                           // the money comes from here
    Destination: deal.supplier_address,       // and can only be paid to here
    Amount: xrpToDrops(deal.amount_xrp),      // 1 XRP = 1,000,000 drops
    Condition: puzzle.getConditionBinary().toString("hex").toUpperCase(),
    CancelAfter: unixTimeToRippleTime(refundableAfter.getTime()), // refundable after this
  };
  return { tx, releaseSecret: puzzle.serializeBinary().toString("hex").toUpperCase() as string };
}

export class XrpLedger implements Ledger {
  // refundDate can be swapped for a short one, so the demo does not wait 24 days
  constructor(private client: Client, private buyer: Wallet, private refundOn = refundDate) {}

  async prepareLock(deal: Parameters<Ledger["prepareLock"]>[0]): Promise<PreparedLock> {
    const refundableAfter = this.refundOn(deal.delivery_days);
    const { tx, releaseSecret } = buildEscrow(this.buyer.address, deal, refundableAfter);
    const ready = await this.client.autofill(tx);  // adds the fee, sequence and expiry
    const signed = this.buyer.sign(ready);         // signing gives us the ID before we send
    return {
      blob: signed.tx_blob,
      hash: signed.hash,
      lastLedger: ready.LastLedgerSequence!,
      sequence: ready.Sequence!,
      releaseSecret,
      buyerAddress: this.buyer.address,
      refundableAfter,
    };
  }

  /** Pay the supplier: give the ledger the puzzle's answer. */
  preparePayout(e: EscrowRef): Promise<PreparedMove> {
    return this.signMove({
      TransactionType: "EscrowFinish",
      Account: this.buyer.address,
      Owner: e.buyer_address,
      OfferSequence: e.escrow_sequence,            // which escrow
      Condition: conditionFrom(e.release_secret),  // the puzzle
      Fulfillment: e.release_secret,               // its answer
    });
  }

  /** Refund the buyer. The ledger refuses this until the deadline has passed. */
  prepareRefund(e: EscrowRef): Promise<PreparedMove> {
    return this.signMove({ TransactionType: "EscrowCancel", Account: this.buyer.address, Owner: e.buyer_address, OfferSequence: e.escrow_sequence });
  }

  private async signMove(tx: EscrowFinish | EscrowCancel): Promise<PreparedMove> {
    const ready = await this.client.autofill(tx);
    const signed = this.buyer.sign(ready);
    return { blob: signed.tx_blob, hash: signed.hash, lastLedger: ready.LastLedgerSequence! };
  }

  async send(blob: string): Promise<void> {
    await this.client.submitAndWait(blob); // send it, then wait until the ledger has a final answer
  }

  /** Ask the ledger what really happened. */
  async checkTransaction(hash: string, lastLedger: number): Promise<TxResult> {
    const now = await this.client.getLedgerIndex(); // latest final ledger, read BEFORE we look
    try {
      const { result } = await this.client.request({
        command: "tx",
        transaction: hash,
        min_ledger: lastLedger - 100,
        max_ledger: lastLedger,
      });
      if (!result.validated) return "not yet";
      const meta = result.meta;
      return typeof meta === "object" && meta.TransactionResult === "tesSUCCESS" ? "succeeded" : "failed";
    } catch (err: any) {
      if (err?.data?.error !== "txnNotFound") throw err;
      // Not there. That only means "failed" once it has expired AND the server searched every ledger it could be in.
      return now > lastLedger && err.data.searched_all === true ? "failed" : "not yet";
    }
  }
}
