import assert from "node:assert/strict";
import { test } from "node:test";
import { Wallet, decode, validate } from "xrpl";
import { makeApp } from "../src/app.ts";
import { getDeal, lockMoney, reconcile } from "../src/deals.ts";
import { XrpLedger, buildEscrow, type Ledger } from "../src/ledger.ts";
import { SUPPLIER, acceptedDeal, db, fakeLedger, mei, minh } from "./helpers.ts";

test("ten clicks at once lock the money only once", async () => {
  const deal = await acceptedDeal(), ledger = fakeLedger();
  await Promise.all(Array.from({ length: 10 }, () => lockMoney(db, ledger, deal.id)));
  assert.equal(ledger.sent, 1);
  assert.equal((await getDeal(db, deal.id)).status, "LOCKED");
});

test("crash after sending: reconcile finds the money is locked", async () => {
  const deal = await acceptedDeal(), ledger = fakeLedger();
  await lockMoney(db, { ...ledger, send: async () => { throw new Error("crash"); } }, deal.id);
  const stuck = await getDeal(db, deal.id);
  assert.equal(stuck.status, "LOCKING");
  assert.ok(stuck.release_secret, "the release secret was saved before sending");
  await reconcile(db, ledger);
  assert.equal((await getDeal(db, deal.id)).status, "LOCKED");
});

test("not on the ledger yet: keep waiting, and do not let her lock again", async () => {
  const deal = await acceptedDeal(), ledger = fakeLedger("not yet");
  await lockMoney(db, ledger, deal.id);
  await reconcile(db, ledger);
  await lockMoney(db, ledger, deal.id);
  assert.equal((await getDeal(db, deal.id)).status, "LOCKING");
  assert.equal(ledger.sent, 1);
});

test("it definitely failed: Mei can try again", async () => {
  const deal = await acceptedDeal(), ledger = fakeLedger("failed");
  await lockMoney(db, ledger, deal.id);
  assert.equal((await getDeal(db, deal.id)).status, "ACCEPTED");
  ledger.result = "succeeded";
  await lockMoney(db, ledger, deal.id);
  assert.equal((await getDeal(db, deal.id)).status, "LOCKED");
});

test("reconcile takes a deal back before it is sent: the old click must not send", async () => {
  const deal = await acceptedDeal(), ledger = fakeLedger();
  const slow: Ledger = { ...ledger, prepareLock: async () => { await reconcile(db, ledger); return ledger.prepareLock(); }, send: ledger.send };
  await lockMoney(db, slow, deal.id);
  assert.equal(ledger.sent, 0);
  assert.equal((await getDeal(db, deal.id)).status, "ACCEPTED");
});

test("the API sends the right status codes and never the release secret", async () => {
  const server = makeApp(db, fakeLedger(), async () => ({ verdict: "looks_fine", note: "ok" })).listen(0);
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const post = (path: string, body: unknown = {}, who = mei) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", cookie: who.cookie }, body: JSON.stringify(body) });
  try {
    const good = { product: "Phone cases", quantity: 200, amountXrp: "50", deliveryDays: 14 };
    const made = await post("/deals", good);
    assert.equal(made.status, 201);
    const { id } = await made.json() as any;
    for (const bad of [{ amountXrp: undefined }, { amountXrp: "-5" }, { quantity: 0 }, { product: " " }, { deliveryDays: 1.5 }]) assert.equal((await post("/deals", { ...good, ...bad })).status, 400);
    assert.equal((await fetch(`${base}/deals/nope`)).status, 404);
    assert.equal((await post(`/deals/${id}/lock`)).status, 409);
    assert.equal((await post(`/deals/${id}/accept`, { supplierAddress: "wrong" }, minh)).status, 400);
    assert.equal((await post(`/deals/${id}/accept`, { supplierAddress: SUPPLIER }, minh)).status, 200);
    assert.equal((await post(`/deals/${id}/accept`, { supplierAddress: SUPPLIER }, minh)).status, 409);
    const locked = await post(`/deals/${id}/lock`);
    assert.equal(locked.status, 200);
    assert.ok(!(await locked.text()).includes("SECRET"));
  } finally { server.close(); }
});

test("the real escrow is valid, and its ID is known before sending", async () => {
  const wallet = Wallet.generate();
  const terms = { supplier_address: SUPPLIER, amount_xrp: "50.000000", delivery_days: 14 };
  const client: any = { autofill: async (tx: any) => ({ ...tx, Fee: "12", Sequence: 7, LastLedgerSequence: 500 }) };
  const lock = await new XrpLedger(client, wallet).prepareLock(terms);
  const tx: any = decode(lock.blob);
  validate(tx);
  assert.equal(tx.Amount, "50000000");
  assert.equal(tx.Destination, SUPPLIER);
  assert.match(lock.hash, /^[0-9A-F]{64}$/);
  const pay = decode((await new XrpLedger(client, wallet).preparePayout({ buyer_address: wallet.address, escrow_sequence: 7, release_secret: lock.releaseSecret })).blob) as any;
  validate(pay);
  assert.equal(pay.Condition, tx.Condition, "the answer matches the puzzle the money was locked with");
  assert.equal(pay.OfferSequence, 7);
  validate(decode((await new XrpLedger(client, wallet).prepareRefund({ buyer_address: wallet.address, escrow_sequence: 7, release_secret: "" })).blob) as any);
  assert.notEqual(buildEscrow(wallet.address, terms, new Date()).releaseSecret, lock.releaseSecret);
});

test("reading the ledger's answer", async () => {
  const ask = (now: number, answer: () => any) => new XrpLedger({ getLedgerIndex: async () => now, request: async () => answer() } as any, Wallet.generate()).checkTransaction("X", 500);
  const missing = (searched_all: boolean) => () => { throw { data: { error: "txnNotFound", searched_all } }; };
  const found = (code: string, validated = true) => () => ({ result: { validated, meta: { TransactionResult: code } } });
  assert.equal(await ask(490, found("tesSUCCESS")), "succeeded");
  assert.equal(await ask(490, found("tesSUCCESS", false)), "not yet");
  assert.equal(await ask(490, found("tecUNFUNDED")), "failed");
  assert.equal(await ask(490, missing(true)), "not yet");  // it could still arrive
  assert.equal(await ask(501, missing(false)), "not yet"); // that server has gaps in its history
  assert.equal(await ask(501, missing(true)), "failed");   // expired, and nowhere to be found
});
