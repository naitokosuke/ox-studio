export const sampleContent: Record<string, string> = {
  "README.md": "# site\n",
  "content/hello-world/index.md": [
    "---",
    "title: Hello, world",
    "description: The first post",
    "date: 2026-12-31",
    "tags:",
    "  - example",
    "---",
    "",
    "The first post.",
    "",
    "![A small square](./square.svg)",
    "",
  ].join("\n"),
  "content/hello-world/square.svg":
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect width="64" height="64" fill="#c2410c"/></svg>\n',
  "content/second-post.md": [
    "---",
    'title: "A single file post"',
    "date: 2026-12-30",
    "draft: true",
    "---",
    "",
    "A post can also be one file.",
    "",
  ].join("\n"),
  "content/broken/index.md":
    '---\ntitle: "never closed\ndate: 2026-01-06\n---\n\nBroken frontmatter.\n',
  "content/docs/guide.md": "---\ntitle: Not a post\n---\n",
};
