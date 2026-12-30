import assert from "node:assert/strict";
import { test } from "node:test";
import { makeApp } from "../src/app.ts";
import { getDeal } from "../src/deals.ts";
import type { PhotoChecker, Verdict } from "../src/photoCheck.ts";
import { confirmDelivery, decideDispute, doDueWork, refund, reportProblem } from "../src/payout.ts";
import { reviewProof, sendProof } from "../src/proof.ts";
import { PNG, acceptedDeal, db, evan, fakeLedger, lockedDeal, mei, minh, passDeadline } from "./helpers.ts";

const ai = (verdict: Verdict): PhotoChecker => async () => ({ verdict, note: `AI: ${verdict}` });
const broken: PhotoChecker = async () => { throw new Error("AI is down"); };
const proof = { courier: "SingPost", tracking: "TEST-1", photo: PNG };
const status = async (id: string) => (await getDeal(db, id)).status;
const provenDeal = async () => sendProof(db, ai("looks_fine"), (await lockedDeal()).id, proof);
const conflict = { status: 409 };

test("the AI's answer decides what happens next, but never pays", async () => {
  for (const [checker, expected] of [[ai("looks_fine"), "PROOF_OK"], [ai("problem_found"), "LOCKED"], [ai("cannot_tell"), "LOCKED"], [broken, "PROOF_REVIEW"]] as const) {
    const deal = await sendProof(db, checker, (await lockedDeal()).id, proof);
    assert.equal(deal.status, expected);
    assert.equal(deal.move_hash, null);
  }
});

test("a courier needs a real-looking tracking number, and a delivery in person always goes to a person", async () => {
  const { id } = await lockedDeal();
  for (const bad of [{ tracking: "" }, { tracking: undefined }, { tracking: "x" }, { tracking: "<script>" }, { courier: "Pigeon" }, { courier: undefined }]) await assert.rejects(sendProof(db, ai("looks_fine"), id, { ...proof, ...bad }), { status: 400 });
  let checks = 0;
  const counting: PhotoChecker = async () => { checks++; return { verdict: "looks_fine", note: "" }; };
  const deal = await sendProof(db, counting, id, { courier: "IN_PERSON", tracking: "ignored", photo: PNG });
  assert.equal(deal.status, "PROOF_REVIEW");
  assert.equal(deal.tracking, null);
  assert.equal(checks, 0, "the AI was not asked");
});

test("after 5 AI checks, a person checks the next photo", async () => {
  const { id } = await lockedDeal();
  let checks = 0;
  const unsure: PhotoChecker = async () => { checks++; return { verdict: "cannot_tell", note: "blurry" }; };
  for (let i = 0; i < 5; i++) assert.equal((await sendProof(db, unsure, id, proof)).status, "LOCKED");
  assert.equal((await sendProof(db, unsure, id, proof)).status, "PROOF_REVIEW");
  assert.equal(checks, 5);
});

test("two uploads at once: only one is checked", async () => {
  const { id } = await lockedDeal();
  let checks = 0;
  const slow: PhotoChecker = async () => { checks++; await new Promise((r) => setTimeout(r, 30)); return { verdict: "looks_fine", note: "" }; };
  const results = await Promise.allSettled([sendProof(db, slow, id, proof), sendProof(db, slow, id, proof)]);
  assert.equal(checks, 1);
  assert.equal(results.filter((r) => r.status === "rejected").length, 1);
});

test("the supplier can ask for a person, who accepts or rejects", async () => {
  const send = async () => sendProof(db, ai("looks_fine"), (await lockedDeal()).id, { ...proof, askPerson: true });
  const a = await send(), b = await send();
  assert.equal(a.status, "PROOF_REVIEW");
  assert.equal((await reviewProof(db, a.id, "accept_proof")).status, "PROOF_OK");
  await assert.rejects(reviewProof(db, b.id, "reject_proof", " "), { status: 400 });
  const rejected = await reviewProof(db, b.id, "reject_proof", "The label is covered.");
  assert.equal(rejected.status, "LOCKED");
  assert.match(rejected.proof_note, /The label is covered/);
  assert.equal(rejected.move_hash, null, "a review never moves money");
  await assert.rejects(reviewProof(db, b.id, "accept_proof"), conflict);
});

test("proof sent too close to the deadline is refused, so Mei always gets her 3 days", async () => {
  const { id } = await lockedDeal();
  await db.query("UPDATE deals SET refundable_after = now() + interval '3 days' WHERE id = $1", [id]);
  await assert.rejects(sendProof(db, ai("looks_fine"), id, proof), conflict);
});

test("ten clicks on confirm pay the supplier once", async () => {
  const { id } = await provenDeal(), ledger = fakeLedger();
  await Promise.all(Array.from({ length: 10 }, () => confirmDelivery(db, ledger, id)));
  assert.equal(ledger.sent, 1);
  assert.equal(await status(id), "PAID");
});

test("confirm and report a problem at the same moment: only one wins", async () => {
  const { id } = await provenDeal(), ledger = fakeLedger();
  const results = await Promise.allSettled([confirmDelivery(db, ledger, id), reportProblem(db, id, "wrong colour")]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await status(id), ledger.sent ? "PAID" : "DISPUTED");
});

test("Mei stays quiet for 3 days, so the supplier is paid. A dispute stops that.", async () => {
  const quiet = await provenDeal(), unhappy = await provenDeal(), recent = await provenDeal(), ledger = fakeLedger();
  await reportProblem(db, unhappy.id, "half the cases are broken");
  await db.query("UPDATE deals SET proof_ok_at = now() - interval '4 days' WHERE id = ANY($1::uuid[])", [[quiet.id, unhappy.id]]);
  await doDueWork(db, ledger);
  assert.equal(await status(quiet.id), "PAID");
  assert.equal(await status(unhappy.id), "DISPUTED");
  assert.equal(await status(recent.id), "PROOF_OK");
});

test("a reviewer can pay the supplier, or approve a refund that waits for the deadline", async () => {
  const a = await provenDeal(), b = await provenDeal(), ledger = fakeLedger();
  for (const d of [a, b]) await reportProblem(db, d.id, "not right");
  assert.equal((await decideDispute(db, ledger, a.id, "pay_supplier")).status, "PAID");
  assert.equal((await decideDispute(db, ledger, b.id, "refund_buyer")).status, "REFUND_APPROVED");
  await assert.rejects(refund(db, ledger, b.id), conflict);
  await passDeadline(b.id);
  await doDueWork(db, ledger);
  assert.equal(await status(b.id), "REFUNDED");
});

test("nothing was ever delivered: Mei is refunded after the deadline, never before", async () => {
  const { id } = await lockedDeal(), ledger = fakeLedger();
  await assert.rejects(refund(db, ledger, id), conflict);
  assert.equal(ledger.sent, 0);
  await passDeadline(id);
  await Promise.all([refund(db, ledger, id), refund(db, ledger, id)]);
  assert.equal(ledger.sent, 1);
  assert.equal(await status(id), "REFUNDED");
  await assert.rejects(confirmDelivery(db, ledger, id), conflict);
});

test("after the deadline the supplier can no longer be paid", async () => {
  const { id } = await provenDeal(), ledger = fakeLedger();
  await passDeadline(id);
  await assert.rejects(confirmDelivery(db, ledger, id), conflict);
  assert.equal(ledger.sent, 0);
});

test("crash while paying: we check the ledger instead of paying twice", async () => {
  const { id } = await provenDeal(), ledger = fakeLedger("not yet");
  await confirmDelivery(db, { ...ledger, send: async () => { throw new Error("crash"); } }, id);
  await doDueWork(db, ledger);
  assert.equal(await status(id), "PAYING", "still unsure, so wait");
  await confirmDelivery(db, ledger, id);
  assert.equal(ledger.sent, 0);
  ledger.result = "succeeded";
  await doDueWork(db, ledger);
  assert.equal(await status(id), "PAID");
});

test("a payment that definitely failed goes back, so it can be tried again", async () => {
  const { id } = await provenDeal(), ledger = fakeLedger("failed");
  assert.equal((await confirmDelivery(db, ledger, id)).status, "PROOF_OK");
  ledger.result = "succeeded";
  assert.equal((await confirmDelivery(db, ledger, id)).status, "PAID");
});

test("a photo check that never finished goes to a person", async () => {
  const { id } = await lockedDeal();
  await db.query("UPDATE deals SET status = 'CHECKING', checking_since = now() - interval '10 minutes' WHERE id = $1", [id]);
  await doDueWork(db, fakeLedger());
  assert.equal(await status(id), "PROOF_REVIEW");
});

test("proof, payout and disputes work over the web", async () => {
  const server = makeApp(db, fakeLedger(), ai("looks_fine")).listen(0);
  const base = `http://127.0.0.1:${(server.address() as any).port}/deals/`;
  const post = (path: string, body: unknown = {}, who = mei) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", cookie: who.cookie }, body: JSON.stringify(body) });
  const upload = (id: string, file: Buffer, tracking = "TEST-1") => {
    const form = new FormData();
    form.set("courier", "SingPost");
    form.set("tracking", tracking);
    form.set("photo", new Blob([new Uint8Array(file)]), "photo.png");
    return fetch(`${base}${id}/proof`, { method: "POST", headers: { cookie: minh.cookie }, body: form });
  };
  try {
    const { id } = await lockedDeal();
    assert.equal((await upload(id, Buffer.from("not a photo"))).status, 400);
    assert.equal((await upload(id, PNG, "")).status, 400);
    assert.equal((await upload(id, Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]))).status, 413);
    assert.equal((await upload((await acceptedDeal()).id, PNG)).status, 409);
    const sent = await upload(id, PNG);
    assert.equal(sent.status, 200);
    assert.ok(!(await sent.text()).includes("SECRET"));
    assert.equal((await post(`${id}/dispute`)).status, 400);
    assert.equal((await post(`${id}/dispute`, { reason: "broken" })).status, 200);
    assert.equal((await post(`${id}/confirm`)).status, 409);
    assert.equal((await post(`${id}/refund`)).status, 409);
    assert.equal((await post(`${id}/decision`, { outcome: "steal" }, evan)).status, 400);
    const done = await post(`${id}/decision`, { outcome: "pay_supplier" }, evan);
    assert.equal(((await done.json()) as any).status, "PAID");
    const other = await provenDeal();
    assert.equal(((await (await post(`${other.id}/confirm`)).json()) as any).status, "PAID");
    assert.equal((await post("nope/refund")).status, 404);
  } finally { server.close(); }
});
