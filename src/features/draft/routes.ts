import { Hono } from "hono";
import { isSafePostPath } from "../../config.ts";
import type { HonoEnv, StudioDeps } from "../../env.ts";
import { deleteImages } from "../image/store.ts";
import { deleteDraft, saveDraft } from "./store.ts";

const maxLength = 1_000_000;

export const draftRoutes = (deps: StudioDeps): Hono<HonoEnv> => {
  const app = new Hono<HonoEnv>();

  app.use("/api/draft", async (context, next) => {
    if (!isSafePostPath(deps.config, context.req.query("path") ?? "")) {
      return context.json({ error: "This is not a post of this site" }, 400);
    }
    await next();
  });

  app.put("/api/draft", async (context) => {
    const body = await context.req
      .json<Record<string, unknown>>()
      .catch((): Record<string, unknown> => ({}));
    const { text, baseOid, baseText } = body;
    const wellFormed =
      typeof text === "string" &&
      typeof baseOid === "string" &&
      (typeof baseText === "string" || baseText === null);
    if (!wellFormed) return context.json({ error: "The draft is not complete" }, 400);
    if (text.length > maxLength) return context.json({ error: "The post is too long" }, 413);
    const updatedAt = deps.clock();
    await saveDraft(
      context.env.DB,
      context.get("session").userId,
      context.req.query("path") ?? "",
      {
        text,
        baseOid,
        baseText,
        updatedAt,
      },
    );
    return context.json({ updatedAt });
  });

  app.delete("/api/draft", async (context) => {
    const { userId } = context.get("session");
    const path = context.req.query("path") ?? "";
    await deleteDraft(context.env.DB, userId, path);
    await deleteImages(context.env.DB, userId, path);
    return context.body(null, 204);
  });

  return app;
};
