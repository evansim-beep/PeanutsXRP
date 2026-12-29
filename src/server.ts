// Starts the website and the API on your own computer, using a test wallet as the buyer.
import { fileURLToPath } from "node:url";
import { Client } from "xrpl";
import { makeApp } from "./app.ts";
import { openDb } from "./db.ts";
import { reconcile } from "./deals.ts";
import { TESTNET, XrpLedger } from "./ledger.ts";
import { doDueWork } from "./payout.ts";
import { askClaude } from "./photoCheck.ts";

try { process.loadEnvFile(); } catch { /* no .env file, which is fine */ }
if (!process.env.ANTHROPIC_API_KEY) console.log("No ANTHROPIC_API_KEY, so every delivery photo will go to a person to check.");

const db = await openDb();
const client = new Client(TESTNET);
await client.connect();
const { wallet } = await client.fundWallet(); // free test XRP
const ledger = new XrpLedger(client, wallet);

// Catch up on anything we missed while we were off, then keep checking every 15 seconds
const check = async () => {
  try {
    await reconcile(db, ledger);
    await doDueWork(db, ledger);
  } catch (err) {
    console.warn("Background check failed, will try again:", (err as Error).message);
  }
  setTimeout(check, 15_000);
};
await check();

const port = Number(process.env.PORT ?? 3000);
const website = fileURLToPath(new URL("../web/dist", import.meta.url));
makeApp(db, ledger, askClaude, website).listen(port, "127.0.0.1", () => console.log(`Running at http://localhost:${port} (test money only)`));
