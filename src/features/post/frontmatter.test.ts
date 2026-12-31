import { describe, expect, test } from "vite-plus/test";
import {
  bodyOf,
  fromTextarea,
  joinPost,
  readFrontmatter,
  setBody,
  setField,
  splitPost,
} from "./frontmatter.ts";

const post = [
  "---",
  "# written by hand",
  'title: "Hello: world"   # keep me',
  "description: >-",
  "  folded text that a formatter",
  "  would love to rewrap",
  "date: 2026-12-31",
  "tags:",
  "  - one",
  "  - two",
  "custom:   { spaced:   'oddly' }",
  "draft: true",
  "---",
  "",
  "Body   with  trailing spaces  ",
  "",
  "---",
  "",
  "after a rule",
  "",
].join("\n");

const samples = [
  post,
  post.replaceAll("\n", "\r\n"),
  "no frontmatter at all\n",
  "---\n---\nempty frontmatter",
  "---\ntitle: a\n---",
  "---\ntitle: [broken\n---\nbody\n",
  "---   \ntitle: a\n---  \nbody without final newline",
  "",
];

const changedLines = (before: string, after: string): string[] => {
  const left = before.split("\n");
  const right = new Set(after.split("\n"));
  return left.filter((line) => !right.has(line));
};

describe("a post that is not edited", () => {
  test.each(samples)("splits and joins back to the same characters: %j", (text) => {
    const parts = splitPost(text);
    expect(parts === undefined ? text : joinPost(parts)).toBe(text);
    expect(setBody(text, bodyOf(text))).toBe(text);
  });

  test("a body passed through a textarea keeps its line endings", () => {
    const windows = post.replaceAll("\n", "\r\n");
    const fromBrowser = bodyOf(windows).replaceAll("\r\n", "\n");
    expect(setBody(windows, fromTextarea(fromBrowser, windows))).toBe(windows);
    expect(setBody(post, fromTextarea(bodyOf(post), post))).toBe(post);
  });
});

describe("editing one field", () => {
  test("changes only that line and keeps its quotes and comment", () => {
    const next = setField(post, "title", "Goodbye");
    expect(changedLines(post, next)).toEqual(['title: "Hello: world"   # keep me']);
    expect(next).toContain('title: "Goodbye"   # keep me');
  });

  test("replaces a block list in place", () => {
    const next = setField(post, "tags", ["three"]);
    expect(changedLines(post, next)).toEqual(["  - one", "  - two"]);
    expect(readFrontmatter(next).values.tags).toEqual(["three"]);
  });

  test("keeps a flow list a flow list", () => {
    const next = setField("---\ntags: [a, b]\nx: 1\n---\n", "tags", ["c", "d"]);
    expect(next).toBe("---\ntags: [ c, d ]\nx: 1\n---\n");
  });

  test("replaces a folded value without touching its neighbours", () => {
    const next = setField(post, "description", "short");
    expect(changedLines(post, next)).toEqual([
      "description: >-",
      "  folded text that a formatter",
      "  would love to rewrap",
    ]);
    expect(readFrontmatter(next).values).toMatchObject({
      description: "short",
      date: "2026-12-31",
    });
  });

  test("flips a boolean", () => {
    const next = setField(post, "draft", false);
    expect(changedLines(post, next)).toEqual(["draft: true"]);
    expect(readFrontmatter(next).values.draft).toBe(false);
  });

  test("adds a missing key at the end of the frontmatter", () => {
    const next = setField(post, "image", "cover.webp");
    expect(changedLines(post, next)).toEqual([]);
    expect(next).toContain("draft: true\nimage: cover.webp\n---\n");
  });

  test("removes the line when the value is emptied", () => {
    const next = setField(post, "date", "");
    expect(changedLines(post, next)).toEqual(["date: 2026-12-31"]);
    expect(next).toContain("would love to rewrap\ntags:");
  });

  test("keeps Windows line endings", () => {
    const windows = post.replaceAll("\n", "\r\n");
    const next = setField(setField(windows, "tags", ["x", "y"]), "image", "a.webp");
    expect(next.replaceAll("\r\n", "")).not.toContain("\n");
    expect(readFrontmatter(next).values).toMatchObject({ tags: ["x", "y"], image: "a.webp" });
  });

  test("creates the frontmatter when there is none", () => {
    expect(setField("body\n", "title", "T")).toBe("---\ntitle: T\n---\nbody\n");
    expect(setField("body\n", "title", "")).toBe("body\n");
  });

  test("writes text that YAML would misread with quotes", () => {
    const next = setField("---\ntitle: a\n---\n", "title", "yes: #1");
    expect(readFrontmatter(next).values.title).toBe("yes: #1");
  });

  test("refuses to guess inside broken YAML", () => {
    expect(() => setField("---\ntitle: [broken\n---\n", "title", "x")).toThrow();
  });
});

test("a YAML mistake is reported with its line in the file", () => {
  const { error } = readFrontmatter('---\ntitle: ok\ndescription: "never closed\n---\nbody\n');
  expect(error?.line).toBeGreaterThanOrEqual(3);
});
