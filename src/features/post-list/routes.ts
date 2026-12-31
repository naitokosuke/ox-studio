import { Hono } from "hono";
import { isPostPath, isSafePostPath, slugOf } from "../../config.ts";
import type { HonoEnv, StudioDeps } from "../../env.ts";
import { listDrafts, readDraft } from "../draft/store.ts";
import type { Draft } from "../draft/store.ts";
import { createGitHub } from "../github/client.ts";
import { readBlobs, readHead, readPost, readTree } from "../github/repository.ts";
import { listImageNames } from "../image/store.ts";
import { readFrontmatter } from "../post/frontmatter.ts";

export interface PostSummary {
  path: string;
  slug: string;
  title: string;
  date: string;
  draft: boolean;
  published: boolean;
  edited: boolean;
}

export interface PostList {
  headOid: string;
  posts: PostSummary[];
}

export interface OpenedPost {
  path: string;
  headOid: string;
  text: string | null;
  images: string[];
  draftImages: string[];
  draft: Draft | null;
}

export const postRoutes = (deps: StudioDeps): Hono<HonoEnv> => {
  const app = new Hono<HonoEnv>();

  const summarize = (
    path: string,
    text: string,
    published: boolean,
    edited: boolean,
  ): PostSummary => {
    const { values } = readFrontmatter(text);
    return {
      path,
      slug: slugOf(deps.config, path),
      title: typeof values.title === "string" ? values.title : "",
      date: typeof values.date === "string" ? values.date : "",
      draft: values.draft === true,
      published,
      edited,
    };
  };

  app.get("/api/posts", async (context) => {
    const session = context.get("session");
    const github = createGitHub(deps.config, deps.fetch, await session.accessToken());
    const headOid = await readHead(github, deps.config);
    const [tree, drafts] = await Promise.all([
      readTree(github, deps.config, headOid),
      listDrafts(context.env.DB, session.userId),
    ]);
    const files = tree.filter(
      (entry) => entry.type === "blob" && isPostPath(deps.config, entry.path),
    );
    const texts = await readBlobs(
      github,
      deps.config,
      files.map((file) => file.sha),
    );
    const known = new Set(files.map((file) => file.path));
    const posts = [
      ...files.map((file) =>
        summarize(file.path, texts.get(file.sha) ?? "", true, drafts.has(file.path)),
      ),
      ...[...drafts]
        .filter(([path]) => !known.has(path))
        .map(([path, draft]) => summarize(path, draft.text, false, true)),
    ];
    posts.sort(
      (left, right) =>
        Number(left.published) - Number(right.published) ||
        right.date.localeCompare(left.date) ||
        left.slug.localeCompare(right.slug),
    );
    return context.json({ headOid, posts } satisfies PostList);
  });

  app.get("/api/post", async (context) => {
    const path = context.req.query("path") ?? "";
    if (!isSafePostPath(deps.config, path)) {
      return context.json({ error: "This is not a post of this site" }, 400);
    }
    const session = context.get("session");
    const github = createGitHub(deps.config, deps.fetch, await session.accessToken());
    const [post, draft, draftImages] = await Promise.all([
      readPost(github, deps.config, path),
      readDraft(context.env.DB, session.userId, path),
      listImageNames(context.env.DB, session.userId, path),
    ]);
    return context.json({
      path,
      headOid: post.headOid,
      text: post.text ?? null,
      images: post.images,
      draftImages,
      draft,
    } satisfies OpenedPost);
  });

  return app;
};
