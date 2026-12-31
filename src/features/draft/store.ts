import type { D1Database } from "@cloudflare/workers-types";

export interface Draft {
  text: string;
  baseOid: string;
  baseText: string | null;
  updatedAt: number;
}

interface Row {
  path: string;
  text: string;
  base_oid: string;
  base_text: string | null;
  updated_at: number;
}

const toDraft = (row: Row): Draft => ({
  text: row.text,
  baseOid: row.base_oid,
  baseText: row.base_text,
  updatedAt: row.updated_at,
});

export const readDraft = async (
  database: D1Database,
  userId: number,
  path: string,
): Promise<Draft | null> => {
  const row = await database
    .prepare("SELECT * FROM drafts WHERE user_id = ? AND path = ?")
    .bind(userId, path)
    .first<Row>();
  return row === null ? null : toDraft(row);
};

export const listDrafts = async (
  database: D1Database,
  userId: number,
): Promise<Map<string, Draft>> => {
  const { results } = await database
    .prepare("SELECT * FROM drafts WHERE user_id = ?")
    .bind(userId)
    .all<Row>();
  return new Map(results.map((row) => [row.path, toDraft(row)]));
};

export const saveDraft = async (
  database: D1Database,
  userId: number,
  path: string,
  draft: Draft,
): Promise<void> => {
  await database
    .prepare(
      `INSERT INTO drafts (user_id, path, text, base_oid, base_text, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id, path) DO UPDATE SET
          text = excluded.text,
          base_oid = excluded.base_oid,
          base_text = excluded.base_text,
          updated_at = excluded.updated_at`,
    )
    .bind(userId, path, draft.text, draft.baseOid, draft.baseText, draft.updatedAt)
    .run();
};

export const deleteDraft = async (
  database: D1Database,
  userId: number,
  path: string,
): Promise<void> => {
  await database
    .prepare("DELETE FROM drafts WHERE user_id = ? AND path = ?")
    .bind(userId, path)
    .run();
};
