// Make someone a reviewer:  npm run reviewer -- evan@example.com
// This is deliberately not an endpoint. Stop the server first if you use the local database.
import { openDb } from "./db.ts";

try { process.loadEnvFile(); } catch { /* no .env file, which is fine */ }
const email = process.argv[2]?.trim().toLowerCase();
if (!email) { console.log("Usage: npm run reviewer -- someone@example.com"); process.exit(1); }
const db = await openDb();
const { rows } = await db.query("UPDATE users SET is_reviewer = true WHERE email = $1 RETURNING name", [email]);
console.log(rows[0] ? `${rows[0].name} is now a reviewer.` : "No account has that email. Sign up first.");
await db.close();
