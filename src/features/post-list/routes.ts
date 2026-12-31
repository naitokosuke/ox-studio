import { Hono } from "hono";
import { isPostPath, slugOf } from "../../config.ts";
import type { HonoEnv, StudioDeps } from "../../env.ts";
import { createGitHub } from "../github/client.ts";
import { readBlobs, readHead, readPost, readTree } from "../github/repository.ts";
import { readFrontmatter } from "../post/frontmatter.ts";

export interface PostSummary {
  path: string;
  slug: string;
  title: string;
  date: string;
  draft: boolean;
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
}

export const postRoutes = (deps: StudioDeps): Hono<HonoEnv> => {
  const app = new Hono<HonoEnv>();

  app.get("/api/posts", async (context) => {
    const github = createGitHub(
      deps.config,
      deps.fetch,
      await context.get("session").accessToken(),
    );
    const headOid = await readHead(github, deps.config);
    const tree = await readTree(github, deps.config, headOid);
    const files = tree.filter(
      (entry) => entry.type === "blob" && isPostPath(deps.config, entry.path),
    );
    const texts = await readBlobs(
      github,
      deps.config,
      files.map((file) => file.sha),
    );
    const posts = files.map((file): PostSummary => {
      const { values } = readFrontmatter(texts.get(file.sha) ?? "");
      return {
        path: file.path,
        slug: slugOf(deps.config, file.path),
        title: typeof values.title === "string" ? values.title : "",
        date: typeof values.date === "string" ? values.date : "",
        draft: values.draft === true,
      };
    });
    posts.sort(
      (left, right) => right.date.localeCompare(left.date) || left.slug.localeCompare(right.slug),
    );
    return context.json({ headOid, posts } satisfies PostList);
  });

  app.get("/api/post", async (context) => {
    const path = context.req.query("path") ?? "";
    if (!isPostPath(deps.config, path) || path.includes("..")) {
      return context.json({ error: "This is not a post of this site" }, 400);
    }
    const github = createGitHub(
      deps.config,
      deps.fetch,
      await context.get("session").accessToken(),
    );
    const post = await readPost(github, deps.config, path);
    return context.json({
      path,
      headOid: post.headOid,
      text: post.text ?? null,
      images: post.images,
    } satisfies OpenedPost);
  });

  return app;
};
