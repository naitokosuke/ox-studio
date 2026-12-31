import { expect, test } from "vite-plus/test";
import { defineStudioConfig } from "../../config.ts";
import { checkPost, localImages } from "./check.ts";

const { fields } = defineStudioConfig({
  repository: { owner: "o", name: "r", branch: "main" },
  content: { directory: "content" },
  site: { origin: "https://example.com" },
  allowedUserIds: [1],
  fields: [
    { name: "title", type: "string", required: true },
    { name: "date", type: "date", required: true },
    { name: "tags", type: "list" },
    { name: "draft", type: "boolean" },
  ],
});

const messages = (text: string, images?: string[]): string[] =>
  checkPost({ text, fields, ...(images === undefined ? {} : { images }) }).map(
    (problem) => problem.message,
  );

test("a good post has no problems", () => {
  expect(messages("---\ntitle: T\ndate: 2026-12-31\ntags: [a]\ndraft: false\n---\nbody\n")).toEqual(
    [],
  );
});

test("a missing title and a missing date are named", () => {
  expect(messages("body only\n")).toEqual(["title is missing", "date is missing"]);
  expect(messages('---\ntitle: ""\ndate: 2026-12-31\n---\n')).toEqual(["title is missing"]);
});

test.each(["2026-1-5", "2026-02-30", "31/12/2026", "2026-12-31T00:00:00"])(
  "the date %s is refused",
  (date) => {
    expect(messages(`---\ntitle: T\ndate: ${date}\n---\n`)).toEqual([
      "date must be a real date written as YYYY-MM-DD",
    ]);
  },
);

test("wrong kinds of values are named", () => {
  expect(messages("---\ntitle: T\ndate: 2026-12-31\ntags: a\ndraft: maybe\n---\n")).toEqual([
    "tags must be a list of text",
    "draft must be true or false",
  ]);
});

test("broken YAML is reported with its line", () => {
  const problems = checkPost({ text: '---\ntitle: "open\n---\n', fields });
  expect(problems).toHaveLength(1);
  expect(problems[0]?.message).toContain("not valid YAML");
  expect(problems[0]?.line).toBeGreaterThan(1);
});

test("images are found in the body but not in code", () => {
  const text = [
    "---",
    "title: T",
    "---",
    "![a](./a.webp) ![b](b%20c.png 'title') ![c](https://example.com/c.png) ![d](/d.png)",
    "```md",
    "![e](e.png)",
    "```",
  ].join("\n");
  expect(localImages(text)).toEqual(["a.webp", "b c.png"]);
});

test("an image that is not next to the post is a problem", () => {
  const text = "---\ntitle: T\ndate: 2026-12-31\n---\n![a](./a.webp)\n";
  expect(messages(text, ["a.webp"])).toEqual([]);
  expect(messages(text, [])).toEqual(["The image a.webp does not exist next to the post"]);
});
