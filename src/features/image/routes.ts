import { Hono } from "hono";
import { isSafePostPath } from "../../config.ts";
import type { HonoEnv, StudioDeps } from "../../env.ts";
import { imageNamePattern, readImage, saveImage } from "./store.ts";

const maxBytes = 1_500_000;
const types = new Set(["image/webp", "image/jpeg", "image/png", "image/gif"]);

export const imageRoutes = (deps: StudioDeps): Hono<HonoEnv> => {
  const app = new Hono<HonoEnv>();

  app.use("/api/draft/image", async (context, next) => {
    if (!isSafePostPath(deps.config, context.req.query("path") ?? "")) {
      return context.json({ error: "This is not a post of this site" }, 400);
    }
    if (!imageNamePattern.test(context.req.query("name") ?? "")) {
      return context.json({ error: "This is not a usable image name" }, 400);
    }
    await next();
  });

  app.put("/api/draft/image", async (context) => {
    const type = context.req.header("content-type") ?? "";
    if (!types.has(type)) return context.json({ error: "This kind of image is not accepted" }, 415);
    const bytes = new Uint8Array(await context.req.arrayBuffer());
    if (bytes.length === 0) return context.json({ error: "The image is empty" }, 400);
    if (bytes.length > maxBytes) {
      return context.json({ error: "The image is too large even after shrinking" }, 413);
    }
    const name = context.req.query("name") ?? "";
    await saveImage(
      context.env.DB,
      context.get("session").userId,
      context.req.query("path") ?? "",
      {
        name,
        type,
        bytes,
      },
    );
    return context.json({ name });
  });

  app.get("/api/draft/image", async (context) => {
    const image = await readImage(
      context.env.DB,
      context.get("session").userId,
      context.req.query("path") ?? "",
      context.req.query("name") ?? "",
    );
    if (image === null) return context.json({ error: "There is no such image" }, 404);
    return context.body(image.bytes as Uint8Array<ArrayBuffer>, 200, {
      "content-type": image.type,
      "content-disposition": "inline",
      "cache-control": "private, no-store",
    });
  });

  return app;
};
