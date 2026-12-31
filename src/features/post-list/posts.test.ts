import { expect, test } from "vite-plus/test";
import { sampleContent } from "../../testing/content.ts";
import { createTestStudio } from "../../testing/studio.ts";

test("the list shows the posts of the content folder, newest first", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  const response = await studio.request("/api/posts");
  expect(await response.json()).toEqual({
    headOid: studio.github.repository.head,
    posts: [
      {
        path: "content/hello-world/index.md",
        slug: "hello-world",
        title: "Hello, world",
        date: "2026-12-31",
        draft: false,
        published: true,
        edited: false,
      },
      {
        path: "content/second-post.md",
        slug: "second-post",
        title: "A single file post",
        date: "2026-12-30",
        draft: true,
        published: true,
        edited: false,
      },
      {
        path: "content/broken/index.md",
        slug: "broken",
        title: "",
        date: "",
        draft: false,
        published: true,
        edited: false,
      },
    ],
  });
});

test("a post opens with exactly the text of the repository", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  const response = await studio.request("/api/post?path=content/hello-world/index.md");
  expect(await response.json()).toEqual({
    path: "content/hello-world/index.md",
    headOid: studio.github.repository.head,
    text: sampleContent["content/hello-world/index.md"],
    images: ["square.svg"],
    draftImages: [],
    draft: null,
  });
});

test("a post that does not exist yet opens empty", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  const response = await studio.request("/api/post?path=content/new-post/index.md");
  expect(await response.json()).toMatchObject({ text: null, images: [] });
});

test.each([
  "README.md",
  "content/docs/guide.md",
  "content/../README.md",
  "content/hello-world/square.svg",
])("%s is not opened as a post", async (path) => {
  const studio = createTestStudio();
  await studio.signIn();
  const response = await studio.request(`/api/post?path=${encodeURIComponent(path)}`);
  expect(response.status).toBe(400);
});

test("the list needs a session", async () => {
  const studio = createTestStudio();
  expect((await studio.request("/api/posts")).status).toBe(401);
  expect(studio.github.queries).toEqual([]);
});

test("a branch that cannot be read is explained", async () => {
  const studio = createTestStudio({
    repository: { owner: "writer", name: "site", branch: "missing" },
    content: { directory: "content" },
    site: { origin: "https://site.example" },
    allowedUserIds: [7],
  });
  await studio.signIn();
  const response = await studio.request("/api/posts");
  expect(response.status).toBe(502);
  expect(await response.text()).toContain("Check that the GitHub App is installed");
});
