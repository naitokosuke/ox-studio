import { expect, test } from "vite-plus/test";
import { sampleContent } from "../../testing/content.ts";
import { createTestStudio } from "../../testing/studio.ts";

const path = "content/hello-world/index.md";
const original = sampleContent[path] ?? "";

const put = (studio: ReturnType<typeof createTestStudio>, target: string, body: unknown) =>
  studio.request(`/api/draft?path=${encodeURIComponent(target)}`, {
    method: "PUT",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });

test("a draft is kept character for character and comes back with the post", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  const text = `${original}\r\nwindows line\ttab  \n`;
  const saved = await put(studio, path, {
    text,
    baseOid: studio.github.repository.head,
    baseText: original,
  });
  expect(await saved.json()).toEqual({ updatedAt: studio.time.now });
  const opened = await (await studio.request(`/api/post?path=${path}`)).json();
  expect(opened).toMatchObject({
    text: original,
    draft: { text, baseOid: studio.github.repository.head, baseText: original },
  });
  expect(studio.github.repository.text(path)).toBe(original);
});

test("the list marks edited posts and shows posts that exist only as a draft", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  const head = studio.github.repository.head;
  await put(studio, path, { text: `${original}more\n`, baseOid: head, baseText: original });
  await put(studio, "content/brand-new/index.md", {
    text: "---\ntitle: Brand new\ndate: 2027-01-01\n---\n",
    baseOid: head,
    baseText: null,
  });
  const { posts } = (await (await studio.request("/api/posts")).json()) as {
    posts: { slug: string; published: boolean; edited: boolean; title: string }[];
  };
  expect(posts.map((post) => [post.slug, post.published, post.edited])).toEqual([
    ["brand-new", false, true],
    ["hello-world", true, true],
    ["second-post", true, false],
    ["broken", true, false],
  ]);
  expect(posts[0]?.title).toBe("Brand new");
});

test("discarding a draft leaves the post as it is in the repository", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  await put(studio, path, {
    text: "changed",
    baseOid: studio.github.repository.head,
    baseText: original,
  });
  const removed = await studio.request(`/api/draft?path=${path}`, { method: "DELETE" });
  expect(removed.status).toBe(204);
  const opened = await (await studio.request(`/api/post?path=${path}`)).json();
  expect(opened).toMatchObject({ text: original, draft: null });
});

test("drafts belong to the writer who wrote them", async () => {
  const studio = createTestStudio({
    repository: { owner: "writer", name: "site", branch: "main" },
    content: { directory: "content" },
    site: { origin: "https://site.example" },
    allowedUserIds: [7, 8],
  });
  await studio.signIn();
  await put(studio, path, {
    text: "mine",
    baseOid: studio.github.repository.head,
    baseText: original,
  });
  studio.cookies.clear();
  await studio.signIn("stranger");
  const opened = await (await studio.request(`/api/post?path=${path}`)).json();
  expect(opened).toMatchObject({ draft: null });
});

test.each([
  ["README.md", { text: "x", baseOid: "1", baseText: null }, 400],
  ["content/../README.md", { text: "x", baseOid: "1", baseText: null }, 400],
  [path, { text: 1, baseOid: "1", baseText: null }, 400],
  [path, { text: "x".repeat(1_000_001), baseOid: "1", baseText: null }, 413],
])("a draft for %s that should not be stored is refused", async (target, body, status) => {
  const studio = createTestStudio();
  await studio.signIn();
  expect((await put(studio, target, body)).status).toBe(status);
});

test("drafts need a session", async () => {
  const studio = createTestStudio();
  expect((await put(studio, path, { text: "x", baseOid: "1", baseText: null })).status).toBe(401);
});
