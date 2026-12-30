import assert from "node:assert/strict";
import { after, test } from "node:test";
import { makeApp } from "../src/app.ts";
import { acceptDeal, createDeal } from "../src/deals.ts";
import { reportProblem } from "../src/payout.ts";
import { sendProof } from "../src/proof.ts";
import { PNG, SUPPLIER, acceptedDeal, db, evan, fakeLedger, lockedDeal, mei, minh, person, stranger } from "./helpers.ts";

const looksFine = async () => ({ verdict: "looks_fine" as const, note: "ok" });
const ledger = fakeLedger();
const server = makeApp(db, ledger, looksFine).listen(0);
after(() => server.close());
const base = `http://127.0.0.1:${(server.address() as any).port}`;
type Who = { cookie: string } | null;
const headers = (who: Who) => ({ "content-type": "application/json", ...(who ? { cookie: who.cookie } : {}) });
const post = (path: string, body: unknown = {}, who: Who = null) => fetch(base + path, { method: "POST", headers: headers(who), body: JSON.stringify(body) });
const get = (path: string, who: Who = null) => fetch(base + path, { headers: headers(who) });
const cookieFrom = (res: Response) => ({ cookie: res.headers.get("set-cookie")!.split(";")[0] });
const terms = { product: "Peanuts", quantity: 100, amountXrp: "10", deliveryDays: 14 };

test("sign up, log out, log in", async () => {
  const signedUp = await post("/signup", { name: "Ana", email: " Ana@Example.com ", password: "peanut butter" });
  assert.equal(signedUp.status, 201);
  assert.match(signedUp.headers.get("set-cookie")!, /HttpOnly/i);
  assert.match(signedUp.headers.get("set-cookie")!, /SameSite=Lax/i);
  const ana = cookieFrom(signedUp);
  assert.equal((await get("/deals", ana)).status, 200);
  assert.equal(((await (await get("/me", ana)).json()) as any).name, "Ana");
  assert.equal((await post("/logout", {}, ana)).status, 204);
  assert.equal((await get("/deals", ana)).status, 401, "the old cookie stops working");
  assert.equal((await get("/me", ana)).status, 401);
  const again = await post("/login", { email: "ANA@example.com", password: "peanut butter" });
  assert.equal(again.status, 200);
  assert.equal((await get("/deals", cookieFrom(again))).status, 200);
});

test("bad sign ups are refused, and nobody can sign up as a reviewer", async () => {
  const good = { name: "Bo", email: "bo@example.com", password: "long enough" };
  for (const bad of [{ name: " " }, { email: "bo" }, { email: undefined }, { password: "short" }, { password: 12345678 }]) assert.equal((await post("/signup", { ...good, ...bad })).status, 400);
  const res = await post("/signup", { ...good, is_reviewer: true, isReviewer: true });
  assert.equal(((await res.json()) as any).isReviewer, false);
  assert.equal((await post("/signup", { ...good, email: "BO@example.com" })).status, 409);
});

test("wrong email and wrong password look exactly the same", async () => {
  await post("/signup", { name: "Cy", email: "cy@example.com", password: "long enough" });
  const wrongPassword = await post("/login", { email: "cy@example.com", password: "not this one" });
  const wrongEmail = await post("/login", { email: "nobody@example.com", password: "not this one" });
  assert.equal(wrongPassword.status, 401);
  assert.equal(wrongEmail.status, 401);
  assert.equal(await wrongPassword.text(), await wrongEmail.text());
});

test("after 10 wrong guesses, even the right password has to wait", async () => {
  await post("/signup", { name: "Di", email: "di@example.com", password: "the right one" });
  const tries = await Promise.all(Array.from({ length: 12 }, () => post("/login", { email: "di@example.com", password: "a wrong one" })));
  assert.equal(tries.filter((r) => r.status === 401).length, 10);
  assert.equal(tries.filter((r) => r.status === 429).length, 2);
  assert.equal((await post("/login", { email: "di@example.com", password: "the right one" })).status, 429);
});

test("the database never holds a real password or a real login token", async () => {
  const eve = await person("eve");
  const { rows: [user] } = await db.query("SELECT * FROM users WHERE id = $1", [eve.id]);
  const { rows: [session] } = await db.query("SELECT * FROM sessions WHERE user_id = $1", [eve.id]);
  assert.ok(!JSON.stringify(user).includes("a good password"));
  assert.ok(!eve.cookie.includes(session.token_hash));
});

test("an expired login does not work", async () => {
  const flo = await person("flo");
  await db.query("UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE user_id = $1", [flo.id]);
  assert.equal((await get("/deals", flo)).status, 401);
});

test("only the right person gets through each door", async () => {
  const { id } = await acceptedDeal();
  const everyone = { nobody: null, mei, minh, evan, stranger };
  const doors: [string, (keyof typeof everyone)[]][] = [["lock", ["mei"]], ["proof", ["minh"]], ["confirm", ["mei"]], ["dispute", ["mei"]], ["refund", ["mei"]], ["decision", ["evan"]]];
  const sentBefore = ledger.sent;
  for (const [door, allowed] of doors) {
    for (const [name, who] of Object.entries(everyone)) {
      if (allowed.includes(name as any)) continue;
      assert.equal((await post(`/deals/${id}/${door}`, {}, who)).status, who ? 403 : 401, `${name} at ${door}`);
    }
  }
  assert.equal(ledger.sent, sentBefore, "no money moved");
  // The right people are let in. Then the deal rules answer: 200, 400 or 409, but never 401 or 403.
  for (const [door, [name]] of doors) assert.ok(![401, 403].includes((await post(`/deals/${id}/${door}`, {}, everyone[name])).status), `${name} at ${door}`);
});

test("the buyer cannot accept their own deal, and only the first supplier gets it", async () => {
  assert.equal((await post("/deals", terms)).status, 401);
  const { id } = await (await post("/deals", terms, mei)).json() as any;
  const accept = (who: Who) => post(`/deals/${id}/accept`, { supplierAddress: SUPPLIER }, who);
  assert.equal((await accept(null)).status, 401);
  assert.equal((await accept(mei)).status, 403);
  const both = await Promise.all([accept(minh), accept(stranger)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
});

test("a reviewer cannot decide a deal they are part of", async () => {
  const deal = await createDeal(db, terms, evan.id);
  await acceptDeal(db, deal.id, SUPPLIER, minh.id);
  assert.equal((await post(`/deals/${deal.id}/decision`, { outcome: "refund_buyer" }, evan)).status, 403);
});

test("someone with only the link sees the basics", async () => {
  const { id } = await lockedDeal();
  for (const who of [null, stranger]) {
    const seen = await (await get(`/deals/${id}`, who)).json() as any;
    assert.deepEqual(Object.keys(seen).sort(), ["amountXrp", "deliveryDays", "id", "product", "quantity", "status", "yourRole"]);
    assert.equal(seen.yourRole, null);
  }
  for (const who of [mei, minh, evan]) assert.ok((await (await get(`/deals/${id}`, who)).json() as any).txHash);
});

test("the photo is only for the people in the deal and the reviewer", async () => {
  const { id } = await lockedDeal();
  assert.equal((await get(`/deals/${id}/photo`, mei)).status, 404);
  await sendProof(db, looksFine, id, { courier: "DHL", tracking: "TEST-1", photo: PNG });
  assert.equal((await get(`/deals/${id}/photo`)).status, 401);
  assert.equal((await get(`/deals/${id}/photo`, stranger)).status, 403);
  for (const who of [mei, minh, evan]) {
    const res = await get(`/deals/${id}/photo`, who);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), PNG);
  }
});

test("the list shows my deals, and a reviewer also sees disputes", async () => {
  const { id } = await lockedDeal();
  const sees = async (who: Who) => (await (await get("/deals", who)).json() as any[]).some((d) => d.id === id);
  assert.deepEqual([await sees(mei), await sees(minh), await sees(evan), await sees(stranger)], [true, true, false, false]);
  await sendProof(db, looksFine, id, { courier: "DHL", tracking: "TEST-1", photo: PNG });
  await reportProblem(db, id, "wrong item");
  assert.deepEqual([await sees(evan), await sees(stranger)], [true, false]);
  const roleOf = async (who: Who) => (await (await get("/deals", who)).json() as any[]).find((d) => d.id === id).yourRole;
  assert.deepEqual([await roleOf(mei), await roleOf(minh), await roleOf(evan)], ["buyer", "supplier", "reviewer"]);
  assert.ok(!(await (await get("/deals", mei)).text()).includes("SECRET"));
});
