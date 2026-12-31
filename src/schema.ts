import type { D1Database } from "@cloudflare/workers-types";

const statements = [
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    login TEXT NOT NULL,
    access_token TEXT NOT NULL,
    access_expires_at INTEGER,
    refresh_token TEXT,
    refresh_expires_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS drafts (
    user_id INTEGER NOT NULL,
    path TEXT NOT NULL,
    text TEXT NOT NULL,
    base_oid TEXT NOT NULL,
    base_text TEXT,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, path)
  )`,
  `CREATE TABLE IF NOT EXISTS draft_images (
    user_id INTEGER NOT NULL,
    path TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    bytes BLOB NOT NULL,
    PRIMARY KEY (user_id, path, name)
  )`,
];

const prepared = new WeakSet<D1Database>();

export const ensureSchema = async (database: D1Database): Promise<void> => {
  if (prepared.has(database)) return;
  await database.batch(statements.map((statement) => database.prepare(statement)));
  prepared.add(database);
};
