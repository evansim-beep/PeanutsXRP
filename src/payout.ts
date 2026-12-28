// Money leaving escrow: to the supplier (pay) or back to the buyer (refund).
// moveMoney follows the same five steps as lockMoney in deals.ts.
import { randomUUID } from "node:crypto";
import type { Db } from "./db.ts";
import { DealError, getDeal } from "./deals.ts";
import type { EscrowRef, Ledger, PreparedMove } from "./ledger.ts";

const PAY = { during: "PAYING", done: "PAID", when: "now() < refundable_after - interval '10 minutes'", wrongTime: "the refund deadline has passed, so the supplier can no longer be paid" };
const REFUND = { during: "REFUNDING", done: "REFUNDED", when: "now() > refundable_after + interval '15 seconds'", wrongTime: "the money cannot be refunded until the deadline has passed" };

/** Mei says it arrived. */
export const confirmDelivery = (db: Db, ledger: Ledger, id: string) => moveMoney(db, id, ["PROOF_OK"], PAY, ledger, (d) => ledger.preparePayout(d));

/** Mei says something is wrong. This pauses the automatic payment. */
export async function reportProblem(db: Db, id: string, reason: unknown) {
  if (typeof reason !== "string" || !reason.trim() || reason.length > 2000) throw new DealError(400, "tell us what went wrong (up to 2000 characters)");
  const { rows } = await db.query("UPDATE deals SET status = 'DISPUTED', dispute_reason = $2 WHERE id::text = $1 AND status = 'PROOF_OK' RETURNING *", [id, reason.trim()]);
  return rows[0] ?? wrongStatus(db, id);
}

/** A person settles a dispute. */
export async function decideDispute(db: Db, ledger: Ledger, id: string, outcome: "pay_supplier" | "refund_buyer") {
  if (outcome === "pay_supplier") return moveMoney(db, id, ["DISPUTED"], PAY, ledger, (d) => ledger.preparePayout(d));
  const { rows } = await db.query("UPDATE deals SET status = 'REFUND_APPROVED' WHERE id::text = $1 AND status = 'DISPUTED' RETURNING *", [id]);
  return rows[0] ?? wrongStatus(db, id);
}

/** Refund Mei. After the deadline this works from any state where the money is still locked. */
export const refund = (db: Db, ledger: Ledger, id: string) =>
  moveMoney(db, id, ["LOCKED", "CHECKING", "PROOF_REVIEW", "PROOF_OK", "DISPUTED", "REFUND_APPROVED"], REFUND, ledger, (d) => ledger.prepareRefund(d));

async function moveMoney(db: Db, id: string, from: string[], move: typeof PAY, ledger: Ledger, prepare: (deal: EscrowRef) => Promise<PreparedMove>) {
  // 1. Only one request can claim the deal, so the money can only be moved once.
  const moveId = randomUUID();
  const claim = await db.query(
    `UPDATE deals SET status_before = status, status = $2, move_id = $3, move_hash = NULL, move_last_ledger = NULL
     WHERE id::text = $1 AND status = ANY($4::text[]) AND ${move.when} RETURNING *`,
    [id, move.during, moveId, from],
  );
  if (!claim.rows[0]) {
    const deal = await getDeal(db, id);
    if (deal.status === move.during || deal.status === move.done) return deal; // a second click
    if (from.includes(deal.status)) throw new DealError(409, move.wrongTime);
    return wrongStatus(db, id);
  }

  // 2. Build and sign. Nothing is sent yet.
  let tx;
  try {
    tx = await prepare(claim.rows[0]);
  } catch (err) {
    await putBack(db, claim.rows[0]);
    throw err;
  }

  // 3. Save its ID before sending.
  const saved = await db.query(
    "UPDATE deals SET move_hash = $3, move_last_ledger = $4 WHERE id::text = $1 AND move_id = $2 AND status = $5 AND move_hash IS NULL RETURNING *",
    [id, moveId, tx.hash, tx.lastLedger, move.during],
  );
  if (!saved.rows[0]) return getDeal(db, id);

  // 4. Send it.
  try {
    await ledger.send(tx.blob);
  } catch (err) {
    console.warn("Lost contact while sending. We will check what happened:", (err as Error).message);
    return getDeal(db, id);
  }

  // 5. Ask the ledger what happened.
  await settleMove(db, ledger, saved.rows[0]);
  return getDeal(db, id);
}

async function settleMove(db: Db, ledger: Ledger, deal: any) {
  const result = deal.move_hash ? await ledger.checkTransaction(deal.move_hash, deal.move_last_ledger) : "failed";
  if (result === "not yet") return;
  if (result === "failed") return putBack(db, deal);
  await db.query("UPDATE deals SET status = $3 WHERE id = $1 AND move_id = $2 AND status = $4", [deal.id, deal.move_id, deal.status === "PAYING" ? "PAID" : "REFUNDED", deal.status]);
}

const putBack = async (db: Db, deal: any) => {
  await db.query(
    `UPDATE deals SET status = status_before, move_id = NULL, move_hash = NULL, move_last_ledger = NULL
     WHERE id = $1 AND move_id = $2 AND status IN ('PAYING','REFUNDING') AND move_hash IS NOT DISTINCT FROM $3`,
    [deal.id, deal.move_id, deal.move_hash],
  );
};

async function wrongStatus(db: Db, id: string): Promise<never> {
  throw new DealError(409, `you cannot do that while the deal is ${(await getDeal(db, id)).status}`);
}

/** Runs every few seconds on the server: finish anything stuck, then do what is due. */
export async function doDueWork(db: Db, ledger: Ledger) {
  const each = async (sql: string, work: (deal: any) => Promise<unknown>) => {
    for (const deal of (await db.query(sql)).rows) {
      try { await work(deal); } catch (err) { console.warn(`Deal ${deal.id}, will try again:`, (err as Error).message); }
    }
  };
  await each("SELECT * FROM deals WHERE status IN ('PAYING','REFUNDING')", (d) => settleMove(db, ledger, d));
  // The photo check stopped halfway (for example a crash), so give it to a person
  await db.query("UPDATE deals SET status = 'PROOF_REVIEW', check_id = NULL, proof_note = 'The photo check did not finish.' WHERE status = 'CHECKING' AND checking_since < now() - interval '5 minutes'");
  // Mei stayed quiet for 3 days, so the supplier is paid
  await each("SELECT id FROM deals WHERE status = 'PROOF_OK' AND proof_ok_at < now() - interval '3 days' AND now() < refundable_after - interval '10 minutes'", (d) => confirmDelivery(db, ledger, d.id));
  // The deadline passed with no accepted proof, or a refund was approved
  await each("SELECT id FROM deals WHERE status IN ('LOCKED','PROOF_REVIEW','REFUND_APPROVED') AND now() > refundable_after + interval '15 seconds'", (d) => refund(db, ledger, d.id));
}
