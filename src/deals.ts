// The rules of a deal. The two important parts are lockMoney and reconcile.
import { randomUUID } from "node:crypto";
import { isValidClassicAddress } from "xrpl";
import type { Db } from "./db.ts";
import type { Ledger } from "./ledger.ts";

/** A problem to report to the user, with the HTTP status code to send. */
export class DealError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const isCount = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 1_000_000;

export async function createDeal(db: Db, input: any, buyerId: string) {
  const { product, quantity, amountXrp, deliveryDays } = input ?? {};
  if (typeof product !== "string" || !product.trim()) throw new DealError(400, "product is required");
  if (!isCount(quantity)) throw new DealError(400, "quantity must be a whole number above 0");
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(String(amountXrp)) || Number(amountXrp) <= 0) throw new DealError(400, "amountXrp must be above 0");
  if (!isCount(deliveryDays) || deliveryDays > 365) throw new DealError(400, "deliveryDays must be 1 to 365");
  const { rows } = await db.query(
    "INSERT INTO deals (product, quantity, amount_xrp, delivery_days, buyer_id) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [product.trim(), quantity, String(amountXrp), deliveryDays, buyerId],
  );
  return rows[0];
}

export async function getDeal(db: Db, id: string) {
  const { rows } = await db.query("SELECT * FROM deals WHERE id::text = $1", [id]);
  if (!rows[0]) throw new DealError(404, "deal not found");
  return rows[0];
}

/** Whoever accepts first becomes the supplier. The buyer cannot accept their own deal. */
export async function acceptDeal(db: Db, id: string, supplierAddress: unknown, supplierId: string) {
  if (typeof supplierAddress !== "string" || !isValidClassicAddress(supplierAddress)) throw new DealError(400, "that is not a valid XRP address");
  const { rows } = await db.query(
    "UPDATE deals SET status = 'ACCEPTED', supplier_address = $2, supplier_id = $3 WHERE id::text = $1 AND status = 'CREATED' AND buyer_id <> $3 RETURNING *",
    [id, supplierAddress, supplierId],
  );
  if (rows[0]) return rows[0];
  const deal = await getDeal(db, id);
  if (deal.buyer_id === supplierId) throw new DealError(403, "you cannot accept your own deal");
  if (!deal.buyer_id) throw new DealError(409, "this deal was made before login existed, so please create a new one");
  throw new DealError(409, `deal is already ${deal.status}`);
}

/** Lock the buyer's money. Safe to call twice, and safe if the server dies at any point. */
export async function lockMoney(db: Db, ledger: Ledger, id: string) {
  // 1. IDEMPOTENCY. Only one click can change ACCEPTED to LOCKING.
  //    A second click finds it is no longer ACCEPTED, changes 0 rows, and stops.
  const lockId = randomUUID();
  const claim = await db.query(
    "UPDATE deals SET status = 'LOCKING', lock_id = $2 WHERE id::text = $1 AND status = 'ACCEPTED' RETURNING *",
    [id, lockId],
  );
  if (!claim.rows[0]) {
    const deal = await getDeal(db, id);
    if (deal.status === "CREATED") throw new DealError(409, "the supplier has not accepted yet");
    return deal; // already locking or locked: return what we have, and move no money
  }

  // 2. Build and sign the escrow. Nothing is sent yet.
  let lock;
  try {
    lock = await ledger.prepareLock(claim.rows[0]);
  } catch (err) {
    await db.query("UPDATE deals SET status = 'ACCEPTED', lock_id = NULL WHERE id::text = $1 AND lock_id = $2 AND tx_hash IS NULL", [id, lockId]);
    throw err;
  }

  // 3. Write down its ID and the release secret BEFORE sending. If we crash after this, we can still find it.
  const saved = await db.query(
    `UPDATE deals SET tx_hash = $3, tx_last_ledger = $4, escrow_sequence = $5, release_secret = $6,
       buyer_address = $7, refundable_after = $8
     WHERE id::text = $1 AND lock_id = $2 AND status = 'LOCKING' AND tx_hash IS NULL RETURNING *`,
    [id, lockId, lock.hash, lock.lastLedger, lock.sequence, lock.releaseSecret, lock.buyerAddress, lock.refundableAfter],
  );
  if (!saved.rows[0]) return getDeal(db, id); // reconcile already took this deal back, so do not send

  // 4. Send it. If the connection drops here, we do not guess. The deal stays LOCKING.
  try {
    await ledger.send(lock.blob);
  } catch (err) {
    console.warn("Lost contact while sending. Reconcile will find out what happened:", (err as Error).message);
    return getDeal(db, id);
  }

  // 5. Ask the ledger what happened, then update our database.
  await settle(db, ledger, saved.rows[0]);
  return getDeal(db, id);
}

/** RECONCILIATION. Find deals stuck in LOCKING and make our database match the ledger. */
export async function reconcile(db: Db, ledger: Ledger) {
  const { rows } = await db.query("SELECT * FROM deals WHERE status = 'LOCKING'");
  for (const deal of rows) {
    try {
      await settle(db, ledger, deal);
    } catch (err) {
      console.warn(`Could not check deal ${deal.id}, will try again:`, (err as Error).message);
    }
  }
}

async function settle(db: Db, ledger: Ledger, deal: any) {
  // No ID saved means we stopped before sending, so no money moved.
  const result = deal.tx_hash ? await ledger.checkTransaction(deal.tx_hash, deal.tx_last_ledger) : "failed";
  if (result === "not yet") return; // it could still go through, so letting her retry could lock the money twice

  if (result === "succeeded") {
    await db.query("UPDATE deals SET status = 'LOCKED' WHERE id = $1 AND lock_id = $2 AND status = 'LOCKING'", [deal.id, deal.lock_id]);
  } else {
    await db.query(
      `UPDATE deals SET status = 'ACCEPTED', lock_id = NULL, tx_hash = NULL, tx_last_ledger = NULL, escrow_sequence = NULL, release_secret = NULL,
         buyer_address = NULL, refundable_after = NULL
       WHERE id = $1 AND lock_id = $2 AND status = 'LOCKING' AND tx_hash IS NOT DISTINCT FROM $3`,
      [deal.id, deal.lock_id, deal.tx_hash],
    );
  }
}

/** My deals, newest first. A reviewer also sees the deals waiting for a decision. The photo is left out because it is big. */
export async function listDeals(db: Db, userId: string, isReviewer: boolean) {
  const { rows } = await db.query(
    `SELECT id, product, quantity, amount_xrp, delivery_days, supplier_address, status, tx_hash, refundable_after,
       courier, tracking, proof_note, proof_ok_at, dispute_reason, move_hash, buyer_id, supplier_id
     FROM deals WHERE buyer_id = $1 OR supplier_id = $1 OR ($2::boolean AND status IN ('PROOF_REVIEW', 'DISPUTED'))
     ORDER BY created_at DESC LIMIT 200`,
    [userId, isReviewer],
  );
  return rows;
}

/** What someone who only has the link may see: enough to decide whether to accept. */
export function basicDeal(d: any) {
  return { id: d.id, product: d.product, quantity: d.quantity, amountXrp: String(d.amount_xrp), deliveryDays: d.delivery_days, status: d.status };
}

/** What a browser may see. The release secret is left out on purpose, and the photo is too big to include. */
export function publicDeal(d: any) {
  return { id: d.id, product: d.product, quantity: d.quantity, amountXrp: String(d.amount_xrp), deliveryDays: d.delivery_days, supplierAddress: d.supplier_address, status: d.status, txHash: d.tx_hash,
    refundableAfter: d.refundable_after, courier: d.courier, tracking: d.tracking, proofNote: d.proof_note, proofOkAt: d.proof_ok_at, disputeReason: d.dispute_reason, payoutTxHash: d.move_hash };
}
