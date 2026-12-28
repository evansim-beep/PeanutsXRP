// The supplier proves delivery. A good proof starts Mei's 3 days. It never pays anyone by itself.
import { randomUUID } from "node:crypto";
import type { Db } from "./db.ts";
import { DealError, getDeal } from "./deals.ts";
import type { PhotoChecker } from "./photoCheck.ts";

// Mei needs 3 full days to report a problem, plus a day to spare, before the refund deadline
const ENOUGH_TIME = "now() < refundable_after - interval '4 days'";
const TOO_LATE = "it is too close to the refund deadline to accept proof";

/** Look at the first bytes to see what the file really is, whatever its name says. */
function imageType(file?: Buffer) {
  if (!file) return null;
  if (file.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (file.subarray(0, 4).toString("latin1") === "RIFF" && file.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export async function sendProof(db: Db, checkPhoto: PhotoChecker, id: string, input: { tracking: unknown; photo?: Buffer; askPerson?: boolean }) {
  const { tracking, photo } = input;
  if (typeof tracking !== "string" || !tracking.trim() || tracking.length > 100) throw new DealError(400, "a tracking number is required");
  const photoType = imageType(photo);
  if (!photo || !photoType) throw new DealError(400, "a JPEG, PNG or WebP photo is required");

  // Only one upload can be checked at a time (same trick as lockMoney)
  const checkId = randomUUID();
  const claim = await db.query(
    `UPDATE deals SET status = 'CHECKING', check_id = $2, checking_since = now(), tracking = $3, photo = $4, photo_type = $5, proof_note = NULL
     WHERE id::text = $1 AND status = 'LOCKED' AND ${ENOUGH_TIME} RETURNING *`,
    [id, checkId, tracking.trim(), photo, photoType],
  );
  if (!claim.rows[0]) {
    const { status } = await getDeal(db, id);
    throw new DealError(409, status === "LOCKED" ? TOO_LATE : `you cannot send proof while the deal is ${status}`);
  }

  let next = "PROOF_REVIEW", note = "The supplier asked for a person to check this.";
  if (!input.askPerson) {
    try {
      const answer = await checkPhoto({ product: claim.rows[0].product, quantity: claim.rows[0].quantity, tracking: tracking.trim(), photo, photoType });
      next = answer.verdict === "looks_fine" ? "PROOF_OK" : "LOCKED"; // LOCKED = the supplier can send a better photo
      note = answer.note;
    } catch (err) {
      console.warn("The AI check did not work, so a person will check it:", (err as Error).message);
      note = "The AI was unavailable, so a person will check this.";
    }
  }
  await db.query(
    "UPDATE deals SET status = $3, proof_note = $4, check_id = NULL, proof_ok_at = CASE WHEN $3 = 'PROOF_OK' THEN now() END WHERE id::text = $1 AND check_id = $2 AND status = 'CHECKING'",
    [id, checkId, next, note],
  );
  return getDeal(db, id);
}

/** A person accepts or rejects a proof that the AI did not decide. */
export async function reviewProof(db: Db, id: string, outcome: "accept_proof" | "reject_proof") {
  const accept = outcome === "accept_proof";
  const { rows } = await db.query(
    `UPDATE deals SET status = $2, proof_ok_at = CASE WHEN $2 = 'PROOF_OK' THEN now() END, proof_note = $3
     WHERE id::text = $1 AND status = 'PROOF_REVIEW' ${accept ? `AND ${ENOUGH_TIME}` : ""} RETURNING *`,
    [id, accept ? "PROOF_OK" : "LOCKED", accept ? "A person accepted this proof." : "A person did not accept this proof."],
  );
  if (rows[0]) return rows[0];
  const { status } = await getDeal(db, id);
  throw new DealError(409, status === "PROOF_REVIEW" ? TOO_LATE : `there is no proof to review while the deal is ${status}`);
}
