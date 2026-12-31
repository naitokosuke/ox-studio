import { DatabaseSync } from "node:sqlite";
import type { D1Database } from "@cloudflare/workers-types";

type Value = null | number | bigint | string | Uint8Array;

export const createTestDatabase = (): D1Database => {
  const database = new DatabaseSync(":memory:");
  const statement = (sql: string, values: Value[] = []) => ({
    bind: (...next: Value[]) => statement(sql, next),
    first: async () => database.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: database.prepare(sql).all(...values), success: true }),
    run: async () => {
      const { changes } = database.prepare(sql).run(...values);
      return { success: true, meta: { changes: Number(changes) } };
    },
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (list: { run: () => Promise<unknown> }[]) =>
      Promise.all(list.map((item) => item.run())),
  } as unknown as D1Database;
};
