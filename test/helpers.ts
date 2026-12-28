import { Wallet } from "xrpl";
import { openDb } from "../src/db.ts";
import { acceptDeal, createDeal, lockMoney } from "../src/deals.ts";
import type { Ledger, TxResult } from "../src/ledger.ts";

export const SUPPLIER = Wallet.generate().address;
export const db = await openDb(process.env.TEST_DATABASE_URL ?? "", "memory://");
export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

/** A pretend ledger, so tests are fast and need no internet. */
export function fakeLedger(result: TxResult = "succeeded") {
  let n = 0;
  const f = {
    sent: 0,
    result,
    async prepareLock() { n++; return { blob: `B${n}`, hash: `HASH${n}`, lastLedger: 100, sequence: n, releaseSecret: `SECRET${n}`, buyerAddress: "rMEI", refundableAfter: new Date(Date.now() + 24 * 86_400_000) }; },
    async preparePayout() { n++; return { blob: `PAY${n}`, hash: `PAYHASH${n}`, lastLedger: 100 }; },
    async prepareRefund() { n++; return { blob: `REF${n}`, hash: `REFHASH${n}`, lastLedger: 100 }; },
    async send() { f.sent++; await new Promise((r) => setTimeout(r, 20)); },
    async checkTransaction() { return f.result; },
  };
  return f satisfies Ledger;
}
export async function acceptedDeal() {
  const deal = await createDeal(db, { product: "Phone cases", quantity: 200, amountXrp: "50", deliveryDays: 14 });
  return acceptDeal(db, deal.id, SUPPLIER);
}
export const lockedDeal = async () => lockMoney(db, fakeLedger(), (await acceptedDeal()).id);
/** Pretend time has passed for one deal. */
export const passDeadline = (id: string) => db.query("UPDATE deals SET refundable_after = now() - interval '1 minute' WHERE id = $1", [id]);
