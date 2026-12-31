import { Hono } from "hono";
import { isSafePostPath, slugOf } from "../../config.ts";
import type { HonoEnv, StudioDeps } from "../../env.ts";
import { deleteDraft } from "../draft/store.ts";
import { createGitHub } from "../github/client.ts";
import { commitFiles, isStale } from "../github/commit.ts";
import type { Commit } from "../github/commit.ts";
import { folderOf, readPost } from "../github/repository.ts";
import { deleteImages, readImages } from "../image/store.ts";
import { checkPost, localImages } from "../post/check.ts";
import type { Problem } from "../post/check.ts";

export type PublishResult =
  | { status: "published"; commit: Commit }
  | { status: "unchanged"; headOid: string }
  | { status: "problems"; problems: Problem[] }
  | { status: "conflict"; headOid: string; theirs: string | null };

const attempts = 3;

export const publishRoutes = (deps: StudioDeps): Hono<HonoEnv> => {
  const app = new Hono<HonoEnv>();

  app.post("/api/publish", async (context) => {
    const path = context.req.query("path") ?? "";
    if (!isSafePostPath(deps.config, path)) {
      return context.json({ error: "This is not a post of this site" }, 400);
    }
    const body = await context.req
      .json<Record<string, unknown>>()
      .catch((): Record<string, unknown> => ({}));
    const { text, baseText } = body;
    if (typeof text !== "string" || (typeof baseText !== "string" && baseText !== null)) {
      return context.json({ error: "The post is not complete" }, 400);
    }
    const session = context.get("session");
    const github = createGitHub(deps.config, deps.fetch, await session.accessToken());
    const finish = async (result: PublishResult, status: 200 | 409 | 422 = 200) => {
      if (result.status === "published" || result.status === "unchanged") {
        await deleteDraft(context.env.DB, session.userId, path);
        await deleteImages(context.env.DB, session.userId, path);
      }
      return context.json(result, status);
    };

    const drafted = await readImages(context.env.DB, session.userId, path);
    const used = new Set(localImages(text));
    const added = drafted.filter((image) => used.has(image.name));
    const folder = folderOf(path);

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const current = await readPost(github, deps.config, path);
      const theirs = current.text ?? null;
      if (theirs !== baseText) {
        return finish({ status: "conflict", headOid: current.headOid, theirs }, 409);
      }
      if (theirs === text) return finish({ status: "unchanged", headOid: current.headOid });
      const problems = checkPost({
        text,
        fields: deps.config.fields,
        images: [...current.images, ...added.map((image) => image.name)],
      });
      if (problems.length > 0) return finish({ status: "problems", problems }, 422);
      const template =
        theirs === null ? deps.config.commitMessage.create : deps.config.commitMessage.update;
      try {
        const commit = await commitFiles(github, deps.config, {
          expectedHeadOid: current.headOid,
          headline: template.replace("{slug}", slugOf(deps.config, path)),
          files: [
            { path, content: new TextEncoder().encode(text) },
            ...added.map((image) => ({ path: `${folder}/${image.name}`, content: image.bytes })),
          ],
        });
        return await finish({ status: "published", commit });
      } catch (error) {
        if (!isStale(error)) throw error;
      }
    }
    return context.json(
      { error: "The branch kept changing while publishing. Try again in a moment." },
      503,
    );
  });

  return app;
};
