import { expect, test } from "vite-plus/test";
import { defineStudioConfig, isPostPath, isSlug, newPostPath, slugOf } from "./config.ts";

const config = defineStudioConfig({
  repository: { owner: "o", name: "r", branch: "main" },
  content: { directory: "content", exclude: ["docs"] },
  site: { origin: "https://example.com" },
  allowedUserIds: [1],
});

test("defaults are filled in", () => {
  expect(config.fields.map((field) => field.name)).toEqual(["title", "description", "date"]);
  expect(config.image.maxWidth).toBe(1280);
});

test("a wrong config says where it is wrong", () => {
  expect(() =>
    defineStudioConfig({
      repository: { owner: "o", name: "r", branch: "main" },
      content: { directory: "/content/" },
      site: { origin: "https://example.com/blog" },
      allowedUserIds: [],
    }),
  ).toThrow(/content\.directory.*\n.*site\.origin.*\n.*allowedUserIds/);
});

test("posts are the Markdown files of the content folder", () => {
  expect(isPostPath(config, "content/a/index.md")).toBe(true);
  expect(isPostPath(config, "content/b.md")).toBe(true);
  expect(isPostPath(config, "content/docs/x.md")).toBe(false);
  expect(isPostPath(config, "content/a/cover.png")).toBe(false);
  expect(isPostPath(config, "other/a.md")).toBe(false);
  expect(isPostPath(config, "content-old/a.md")).toBe(false);
});

test("slugs and paths map to each other", () => {
  expect(slugOf(config, "content/a/index.md")).toBe("a");
  expect(slugOf(config, "content/b.md")).toBe("b");
  expect(newPostPath(config, "new-post")).toBe("content/new-post/index.md");
  expect(isSlug("new-post-2")).toBe(true);
  expect(isSlug("New Post")).toBe(false);
  expect(isSlug("../x")).toBe(false);
});
