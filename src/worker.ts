import type { ExecutionContext } from "@cloudflare/workers-types";
import { Hono } from "hono";

export interface Studio {
  fetch: (request: Request, env: unknown, context?: ExecutionContext) => Promise<Response>;
}

export const createStudio = (): Studio => {
  const app = new Hono();
  app.get("/api/health", (context) => context.json({ ok: true }));
  return {
    fetch: async (request, env, context) => app.fetch(request, env as object, context),
  };
};
