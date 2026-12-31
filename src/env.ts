import type { D1Database } from "@cloudflare/workers-types";
import type { Clock } from "./clock.ts";
import type { StudioConfig } from "./config.ts";
import type { Session } from "./features/session/session.ts";

export interface StudioEnv {
  DB: D1Database;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
}

export interface StudioDeps {
  config: StudioConfig;
  fetch: typeof fetch;
  clock: Clock;
}

export interface HonoEnv {
  Bindings: StudioEnv;
  Variables: { session: Session };
}
