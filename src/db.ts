// The database: one table, "deals".
// On your laptop this is PGlite, a real Postgres that lives in a folder.
// When the site goes live, DATABASE_URL points it at a hosted Postgres instead.
import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

export interface Db {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS deals (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product           TEXT NOT NULL,
  quantity          INTEGER NOT NULL CHECK (quantity > 0),
  amount_xrp        NUMERIC(20,6) NOT NULL CHECK (amount_xrp > 0),
  delivery_days     INTEGER NOT NULL CHECK (delivery_days > 0),
  supplier_address  TEXT,
  status            TEXT NOT NULL DEFAULT 'CREATED'
                    CHECK (status IN ('CREATED','ACCEPTED','LOCKING','LOCKED',
                      'CHECKING','PROOF_REVIEW','PROOF_OK','DISPUTED','REFUND_APPROVED',
                      'PAYING','PAID','REFUNDING','REFUNDED')),

  -- Filled in while the money is being locked
  lock_id           UUID,    -- which click is doing the locking
  tx_hash           TEXT,    -- the transaction's ID on the XRP Ledger
  tx_last_ledger    INTEGER, -- after this ledger number, the transaction can never go through
  escrow_sequence   INTEGER, -- needed later to release or refund
  release_secret    TEXT,    -- needed later to pay the supplier. Never send this to a browser.
  buyer_address     TEXT,    -- whose wallet the money came from
  refundable_after  TIMESTAMPTZ, -- before this only the supplier can be paid; after it, only a refund works

  -- Filled in when the supplier sends proof
  tracking          TEXT,
  photo             BYTEA,
  photo_type        TEXT,
  proof_note        TEXT,    -- what the AI or the reviewer said
  check_id          UUID,    -- which upload is being checked
  checking_since    TIMESTAMPTZ,
  proof_ok_at       TIMESTAMPTZ, -- the buyer's 3 days start here
  dispute_reason    TEXT,

  -- Filled in while the money is being paid out or refunded
  move_id           UUID,
  move_hash         TEXT,
  move_last_ledger  INTEGER,
  status_before     TEXT,    -- where to go back to if the payment fails

  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);`;

export async function openDb(url = process.env.DATABASE_URL, folder = "data/db"): Promise<Db> {
  if (!url && folder !== "memory://") mkdirSync(folder, { recursive: true });
  const db: Db = url ? new pg.Pool({ connectionString: url }) : new PGlite(folder);
  await db.query(SCHEMA);
  return db;
}
