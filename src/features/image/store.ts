import type { D1Database } from "@cloudflare/workers-types";

export interface DraftImage {
  name: string;
  type: string;
  bytes: Uint8Array;
}

interface Row {
  name: string;
  type: string;
  bytes: ArrayBuffer | Uint8Array | number[];
}

const toImage = (row: Row): DraftImage => ({
  name: row.name,
  type: row.type,
  bytes: row.bytes instanceof Uint8Array ? row.bytes : new Uint8Array(row.bytes),
});

export const imageNamePattern = /^[a-z0-9][a-z0-9._-]{0,80}\.(?:webp|jpe?g|png|gif)$/;

export const saveImage = async (
  database: D1Database,
  userId: number,
  path: string,
  image: DraftImage,
): Promise<void> => {
  await database
    .prepare(
      `INSERT INTO draft_images (user_id, path, name, type, bytes) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (user_id, path, name) DO UPDATE SET type = excluded.type, bytes = excluded.bytes`,
    )
    .bind(userId, path, image.name, image.type, image.bytes)
    .run();
};

export const listImageNames = async (
  database: D1Database,
  userId: number,
  path: string,
): Promise<string[]> => {
  const { results } = await database
    .prepare("SELECT name FROM draft_images WHERE user_id = ? AND path = ? ORDER BY name")
    .bind(userId, path)
    .all<{ name: string }>();
  return results.map((row) => row.name);
};

export const readImages = async (
  database: D1Database,
  userId: number,
  path: string,
): Promise<DraftImage[]> => {
  const { results } = await database
    .prepare("SELECT name, type, bytes FROM draft_images WHERE user_id = ? AND path = ?")
    .bind(userId, path)
    .all<Row>();
  return results.map(toImage);
};

export const readImage = async (
  database: D1Database,
  userId: number,
  path: string,
  name: string,
): Promise<DraftImage | null> => {
  const row = await database
    .prepare(
      "SELECT name, type, bytes FROM draft_images WHERE user_id = ? AND path = ? AND name = ?",
    )
    .bind(userId, path, name)
    .first<Row>();
  return row === null ? null : toImage(row);
};

export const deleteImages = async (
  database: D1Database,
  userId: number,
  path: string,
): Promise<void> => {
  await database
    .prepare("DELETE FROM draft_images WHERE user_id = ? AND path = ?")
    .bind(userId, path)
    .run();
};
