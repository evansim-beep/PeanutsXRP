// Watch it happen on the real XRP test ledger:  npm run demo
import { Client } from "xrpl";
import { signUp } from "./auth.ts";
import { openDb } from "./db.ts";
import { acceptDeal, createDeal, getDeal, lockMoney, reconcile } from "./deals.ts";
import { confirmDelivery, refund } from "./payout.ts";
import { sendProof } from "./proof.ts";
import { TESTNET, XrpLedger, explorerLink, type Ledger } from "./ledger.ts";

const say = (text = "") => console.log(text);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const db = await openDb("", "memory://"); // a fresh database that disappears afterwards
const client = new Client(TESTNET);
say("Connecting to the XRP test ledger and getting free test money...");
await client.connect();
try {
  const mei = await client.fundWallet();
  const supplier = await client.fundWallet();
  say(`  Mei's wallet:      ${mei.wallet.address} (${mei.balance} test XRP)`);
  say(`  Supplier's wallet: ${supplier.wallet.address}`);

  const real = new XrpLedger(client, mei.wallet);
  let sent = 0;
  const wrap = (l: XrpLedger, send = (b: string) => { sent++; return l.send(b); }): Ledger => ({
    prepareLock: (d) => l.prepareLock(d),
    preparePayout: (e) => l.preparePayout(e),
    prepareRefund: (e) => l.prepareRefund(e),
    checkTransaction: (h, n) => l.checkTransaction(h, n),
    send,
  });
  const ledger = wrap(real);
  const buyer = await signUp(db, { name: "Mei", email: "mei@example.com", password: "demo-password-1" });
  const seller = await signUp(db, { name: "Minh", email: "minh@example.com", password: "demo-password-2" });
  const newDeal = async (product: string) => {
    const deal = await createDeal(db, { product, quantity: 200, amountXrp: "5", deliveryDays: 14 }, buyer.id);
    return acceptDeal(db, deal.id, supplier.wallet.address, seller.id);
  };

  say("\nPART 1: Mei double-clicks \"Lock\"");
  const one = await newDeal("Phone cases");
  say(`  Before: ${one.status}`);
  await Promise.all([lockMoney(db, ledger, one.id), lockMoney(db, ledger, one.id)]);
  const oneAfter = await getDeal(db, one.id);
  say(`  Clicks: 2. Transactions sent: ${sent}.`);
  say(`  After:  ${oneAfter.status}`);
  say(`  See it: ${explorerLink(oneAfter.tx_hash)}`);

  say("\nPART 2: the server loses contact just after sending");
  const two = await newDeal("Tote bags");
  const flaky = wrap(real, async (b) => { await real.send(b); throw new Error("pretend crash"); });
  await lockMoney(db, flaky, two.id);
  say(`  Our database says: ${(await getDeal(db, two.id)).status} (we do not know yet)`);
  say("  Server restarts and asks the ledger...");
  for (let i = 0; i < 10 && (await getDeal(db, two.id)).status === "LOCKING"; i++) {
    await reconcile(db, ledger);
    if ((await getDeal(db, two.id)).status === "LOCKING") await pause(3000);
  }
  const twoAfter = await getDeal(db, two.id);
  say(`  Our database says: ${twoAfter.status}`);
  if (twoAfter.tx_hash) say(`  See it: ${explorerLink(twoAfter.tx_hash)}`);

  say("\nPART 3: the parcel arrives, and Mei double-clicks \"Yes, pay the supplier\"");
  const pretendAi = async () => ({ verdict: "looks_fine" as const, note: "Pretend AI: sealed parcel, label matches." });
  const photo = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); // stands in for a real photo
  const proven = await sendProof(db, pretendAi, one.id, { courier: "Other", tracking: "SAMPLE-12345", photo });
  say(`  After the photo: ${proven.status} (no money has moved)`);
  const supplierHad = await client.getXrpBalance(supplier.wallet.address);
  sent = 0;
  await Promise.all([confirmDelivery(db, ledger, one.id), confirmDelivery(db, ledger, one.id)]);
  const paid = await getDeal(db, one.id);
  say(`  Clicks: 2. Transactions sent: ${sent}.`);
  say(`  After:  ${paid.status}. Supplier's balance: ${supplierHad} -> ${await client.getXrpBalance(supplier.wallet.address)}`);
  if (paid.move_hash) say(`  See it: ${explorerLink(paid.move_hash)}`);

  say("\nPART 4: the supplier never delivers (with a 20 second deadline instead of 24 days)");
  const hurry = wrap(new XrpLedger(client, mei.wallet, () => new Date(Date.now() + 20_000)));
  const three = await newDeal("Mugs");
  say(`  Locked: ${(await lockMoney(db, hurry, three.id)).status}`);
  await refund(db, hurry, three.id).catch((err) => say(`  Refund too early: ${err.message}`));
  say("  Waiting for the deadline...");
  await pause(40_000);
  const back = await refund(db, hurry, three.id);
  say(`  After the deadline: ${back.status}`);
  if (back.move_hash) say(`  See it: ${explorerLink(back.move_hash)}`);
  say(`\nMei's balance now: ${await client.getXrpBalance(mei.wallet.address)} test XRP`);
} finally {
  await client.disconnect();
}
