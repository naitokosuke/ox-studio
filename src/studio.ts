import { Hono } from "hono";
import { publicConfig } from "./config.ts";
import type { HonoEnv, StudioDeps } from "./env.ts";
import { draftRoutes } from "./features/draft/routes.ts";
import { GitHubError } from "./features/github/client.ts";
import { imageRoutes } from "./features/image/routes.ts";
import { liveRoutes } from "./features/live/routes.ts";
import { postRoutes } from "./features/post-list/routes.ts";
import { publishRoutes } from "./features/publish/routes.ts";
import { sessionRoutes } from "./features/session/routes.ts";
import { readSession, SignedOutError } from "./features/session/session.ts";
import { ensureSchema } from "./schema.ts";

export interface AppAsset {
  type: string;
  body: string;
}

export type AppAssets = Record<string, AppAsset>;

const pageHeaders = (siteOrigin: string): Record<string, string> => ({
  "content-security-policy": [
    "default-src 'self'",
    "img-src 'self' blob: data:",
    "style-src 'self' 'unsafe-inline'",
    `frame-src ${siteOrigin}`,
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; "),
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
});

export const createStudioApp = (deps: StudioDeps, assets: AppAssets): Hono<HonoEnv> => {
  const app = new Hono<HonoEnv>();

  app.use(async (context, next) => {
    const method = context.req.method;
    if (method !== "GET" && method !== "HEAD") {
      const sameOrigin = context.req.header("origin") === new URL(context.req.url).origin;
      if (!sameOrigin) return context.json({ error: "This request came from another site" }, 403);
    }
    await ensureSchema(context.env.DB);
    await next();
    for (const [name, value] of Object.entries(pageHeaders(deps.config.site.origin))) {
      context.res.headers.set(name, value);
    }
  });

  app.onError((error, context) => {
    if (error instanceof SignedOutError) return context.json({ error: error.message }, 401);
    if (error instanceof GitHubError) {
      const status = error.status === 401 ? 401 : 502;
      return context.json({ error: `GitHub: ${error.message}` }, status);
    }
    console.error(error);
    return context.json({ error: "Something went wrong in the Studio" }, 500);
  });

  app.route("/", sessionRoutes(deps));

  app.use("/api/*", async (context, next) => {
    context.header("cache-control", "no-store");
    const session = await readSession(context, deps);
    if (session === undefined) {
      return context.json({ error: "Sign in first", title: deps.config.title }, 401);
    }
    context.set("session", session);
    await next();
  });

  app.get("/api/session", (context) => {
    const { userId, login } = context.get("session");
    return context.json({ user: { id: userId, login }, config: publicConfig(deps.config) });
  });

  app.route("/", postRoutes(deps));
  app.route("/", imageRoutes(deps));
  app.route("/", draftRoutes(deps));
  app.route("/", publishRoutes(deps));
  app.route("/", liveRoutes(deps));

  app.all("/api/*", (context) => context.json({ error: "There is nothing here" }, 404));

  app.get("*", (context) => {
    const asset = assets[context.req.path];
    if (asset !== undefined) {
      return context.body(asset.body, 200, {
        "content-type": asset.type,
        "cache-control": "public, max-age=31536000, immutable",
      });
    }
    const page = assets["/index.html"];
    if (page === undefined) return context.text("The Studio screen was not built", 500);
    return context.body(page.body, 200, { "content-type": page.type, "cache-control": "no-cache" });
  });

  return app;
};
