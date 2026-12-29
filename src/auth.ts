// Login and permissions. "Who are you?" comes first, then "are you allowed to do this to this deal?"
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Request, RequestHandler } from "express";
import type { Db } from "./db.ts";
import { DealError, getDeal } from "./deals.ts";

export interface User { id: string; name: string; email: string; is_reviewer: boolean }
type Role = "buyer" | "supplier" | "reviewer";

const scramble = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const DAYS = 7; // how long a login lasts

// ---------- Passwords ----------

/** Turn a password into something we can check later but never read back. */
async function hashPassword(password: string) {
  const salt = randomBytes(16); // different for every person, so equal passwords look different
  return `${salt.toString("hex")}:${(await scramble(password, salt, 64)).toString("hex")}`;
}

async function passwordMatches(password: string, saved: string) {
  const [salt, hash] = saved.split(":").map((part) => Buffer.from(part, "hex"));
  return timingSafeEqual(await scramble(password, salt, 64), hash);
}

// Used when the email does not exist, so a wrong email takes as long as a wrong password
const NOBODY = await hashPassword(randomBytes(16).toString("hex"));

// ---------- Sign up, log in, log out ----------

const cleanEmail = (email: unknown) => (typeof email === "string" ? email.trim().toLowerCase() : "");

export async function signUp(db: Db, input: any): Promise<User> {
  const { name, password } = input ?? {};
  const email = cleanEmail(input?.email);
  if (typeof name !== "string" || !name.trim() || name.length > 100) throw new DealError(400, "name is required");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new DealError(400, "that is not a valid email");
  if (typeof password !== "string" || password.length < 8 || password.length > 200) throw new DealError(400, "the password must be 8 to 200 characters");
  const { rows } = await db.query(
    "INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id, name, email, is_reviewer",
    [name.trim(), email, await hashPassword(password)],
  );
  if (!rows[0]) throw new DealError(409, "that email already has an account");
  return rows[0];
}

export async function logIn(db: Db, input: any): Promise<User> {
  const password = typeof input?.password === "string" ? input.password.slice(0, 201) : "";
  const { rows } = await db.query("SELECT * FROM users WHERE email = $1", [cleanEmail(input?.email)]);
  const matches = await passwordMatches(password, rows[0]?.password_hash ?? NOBODY);
  // The same message for both, so nobody can find out which emails have accounts by trying to log in
  if (!rows[0] || !matches) throw new DealError(401, "wrong email or password");
  const { id, name, email, is_reviewer } = rows[0];
  return { id, name, email, is_reviewer };
}

// ---------- Sessions: remembering who is logged in ----------

// We save only a hash of the token, so a stolen database cannot be used to log in as someone
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Start a login. The browser keeps the token in a cookie. */
export async function startSession(db: Db, userId: string) {
  const token = randomBytes(32).toString("hex");
  await db.query("DELETE FROM sessions WHERE expires_at < now()");
  await db.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${DAYS} days')`, [hashToken(token), userId]);
  return token;
}

export const endSession = (db: Db, token: string) => db.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);

export const cookieSettings = {
  httpOnly: true, // code on the page cannot read it
  sameSite: "lax", // other websites cannot use it to make requests as you
  secure: process.env.NODE_ENV === "production", // once online, only send it over https
  maxAge: DAYS * 24 * 60 * 60 * 1000,
} as const;

/** Read our cookie from the request. */
export const readToken = (req: Request) => /(?:^|;\s*)session=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie ?? "")?.[1];

/** Who is making this request? Null if nobody is logged in. */
export async function whoIs(db: Db, req: Request): Promise<User | null> {
  const token = readToken(req);
  if (!token) return null;
  const { rows } = await db.query(
    "SELECT u.id, u.name, u.email, u.is_reviewer FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()",
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

// ---------- Permissions ----------

/** What is this person in this deal? A reviewer who is part of the deal does not count as its reviewer. */
export function roleIn(deal: any, user: User | null): Role | null {
  if (!user) return null;
  if (deal.buyer_id === user.id) return "buyer";
  if (deal.supplier_id === user.id) return "supplier";
  return user.is_reviewer ? "reviewer" : null;
}

/** The guard at the door. It runs before the endpoint, and stops anyone who is not allowed in. */
export const guards = (db: Db) => ({
  mustBeLoggedIn: (async (req, res, next) => {
    res.locals.user = await whoIs(db, req);
    if (!res.locals.user) throw new DealError(401, "please log in first");
    next();
  }) satisfies RequestHandler,

  mustBe: (...allowed: Role[]): RequestHandler => async (req, res, next) => {
    const user = await whoIs(db, req);
    if (!user) throw new DealError(401, "please log in first");
    const deal = await getDeal(db, String(req.params.id));
    const role = roleIn(deal, user);
    if (!role || !allowed.includes(role)) throw new DealError(403, `only the ${allowed.join(" or ")} of this deal can do that`);
    res.locals.user = user;
    next();
  },
});

/** Stop someone guessing passwords: 10 wrong tries, then wait 15 minutes. */
export function loginLimiter(max = 10, minutes = 15) {
  const tries = new Map<string, { count: number; until: number }>();
  const key = (req: Request) => `${req.ip}|${cleanEmail(req.body?.email)}`;
  return {
    /** Count this try before checking the password, so many tries at once are all counted. */
    start(req: Request) {
      const now = Date.now();
      for (const [k, t] of tries) if (t.until < now) tries.delete(k);
      const t = tries.get(key(req)) ?? { count: 0, until: now + minutes * 60_000 };
      if (t.count >= max) throw new DealError(429, "too many tries, please wait 15 minutes");
      t.count++;
      tries.set(key(req), t);
    },
    success: (req: Request) => void tries.delete(key(req)),
  };
}
