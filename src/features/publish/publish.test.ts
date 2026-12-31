import { expect, test } from "vite-plus/test";
import { sampleContent } from "../../testing/content.ts";
import { createTestStudio } from "../../testing/studio.ts";

const path = "content/hello-world/index.md";
const original = sampleContent[path] ?? "";
const edited = original.replace(
  "The first post.",
  "最初の記事です。\r\nWindows の改行と\ttab と末尾の空白  ",
);

type Studio = ReturnType<typeof createTestStudio>;

const publish = (studio: Studio, target: string, body: unknown) =>
  studio.request(`/api/publish?path=${encodeURIComponent(target)}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });

const saveDraft = (studio: Studio, text: string) =>
  studio.request(`/api/draft?path=${path}`, {
    method: "PUT",
    body: JSON.stringify({ text, baseOid: studio.github.repository.head, baseText: original }),
    headers: { "content-type": "application/json" },
  });

const draftCount = (studio: Studio) =>
  studio.env.DB.prepare("SELECT count(*) AS n FROM drafts").first<{ n: number }>();

const signedIn = async (): Promise<Studio> => {
  const studio = createTestStudio();
  await studio.signIn();
  return studio;
};

test("publishing writes one commit with exactly the text that was sent", async () => {
  const studio = await signedIn();
  const { repository } = studio.github;
  const before = repository.head;
  await saveDraft(studio, edited);
  const response = await publish(studio, path, { text: edited, baseText: original });
  const result = (await response.json()) as { status: string; commit: { oid: string } };
  expect(result.status).toBe("published");
  expect(repository.head).toBe(result.commit.oid);
  expect(repository.commits.size).toBe(2);
  expect(repository.commits.get(repository.head)?.message).toBe("Update hello-world");
  expect(repository.text(path)).toBe(edited);
  for (const [file, content] of Object.entries(sampleContent)) {
    if (file !== path) expect(repository.text(file)).toBe(content);
  }
  expect(repository.commits.get(before)?.files.size).toBe(
    repository.commits.get(repository.head)?.files.size,
  );
  expect(await draftCount(studio)).toEqual({ n: 0 });
});

test("a post that was not changed is not committed", async () => {
  const studio = await signedIn();
  const response = await publish(studio, path, { text: original, baseText: original });
  expect(await response.json()).toMatchObject({ status: "unchanged" });
  expect(studio.github.repository.commits.size).toBe(1);
});

test.each([
  ["a missing title", original.replace("title: Hello, world\n", ""), "title is missing"],
  ["an impossible date", original.replace("2026-12-31", "2026-02-30"), "date must be a real date"],
  ["broken YAML", original.replace("title: Hello, world", 'title: "Hello'), "not valid YAML"],
  [
    "an image that is not there",
    `${original}\n![x](./missing.png)\n`,
    "missing.png does not exist",
  ],
])("%s stops the post before it is saved, with the reason", async (_name, text, reason) => {
  const studio = await signedIn();
  const response = await publish(studio, path, { text, baseText: original });
  expect(response.status).toBe(422);
  expect(JSON.stringify(await response.json())).toContain(reason);
  expect(studio.github.repository.commits.size).toBe(1);
});

test("when the branch moved but the post did not, the commit lands on the new head", async () => {
  const studio = await signedIn();
  const { repository } = studio.github;
  repository.commit({ "README.md": "# changed by someone else\n" });
  const response = await publish(studio, path, { text: edited, baseText: original });
  expect(await response.json()).toMatchObject({ status: "published" });
  expect(repository.text(path)).toBe(edited);
  expect(repository.text("README.md")).toBe("# changed by someone else\n");
});

test("when the branch moves at the last moment, publishing tries again on the new head", async () => {
  const studio = await signedIn();
  const { repository } = studio.github;
  repository.beforeCommit.push(() => repository.commit({ "README.md": "# raced\n" }));
  const response = await publish(studio, path, { text: edited, baseText: original });
  expect(await response.json()).toMatchObject({ status: "published" });
  expect(repository.commits.size).toBe(3);
  expect(repository.text(path)).toBe(edited);
  expect(repository.text("README.md")).toBe("# raced\n");
});

test("when the post itself changed, nothing is written and both versions come back", async () => {
  const studio = await signedIn();
  const { repository } = studio.github;
  await saveDraft(studio, edited);
  const theirs = original.replace("Hello, world", "Changed elsewhere");
  repository.commit({ [path]: theirs });
  const response = await publish(studio, path, { text: edited, baseText: original });
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ status: "conflict", headOid: repository.head, theirs });
  expect(repository.text(path)).toBe(theirs);
  expect(await draftCount(studio)).toEqual({ n: 1 });
  const chosen = await publish(studio, path, { text: edited, baseText: theirs });
  expect(await chosen.json()).toMatchObject({ status: "published" });
  expect(repository.text(path)).toBe(edited);
});

test("a post that changes during the last moment is a conflict, not an overwrite", async () => {
  const studio = await signedIn();
  const { repository } = studio.github;
  const theirs = original.replace("Hello, world", "Raced");
  repository.beforeCommit.push(() => repository.commit({ [path]: theirs }));
  const response = await publish(studio, path, { text: edited, baseText: original });
  expect(response.status).toBe(409);
  expect(repository.text(path)).toBe(theirs);
});

test("a new post is created, and not over a post that appeared meanwhile", async () => {
  const studio = await signedIn();
  const { repository } = studio.github;
  const fresh = "content/fresh/index.md";
  const text = "---\ntitle: Fresh\ndate: 2027-01-01\n---\n\nNew.\n";
  const response = await publish(studio, fresh, { text, baseText: null });
  expect(await response.json()).toMatchObject({ status: "published" });
  expect(repository.text(fresh)).toBe(text);
  expect(repository.commits.get(repository.head)?.message).toBe("Add fresh");
  const again = await publish(studio, fresh, { text: `${text}more\n`, baseText: null });
  expect(again.status).toBe(409);
});

test("publishing needs a session and a post path", async () => {
  const studio = createTestStudio();
  expect((await publish(studio, path, { text: edited, baseText: original })).status).toBe(401);
  await studio.signIn();
  expect((await publish(studio, "README.md", { text: "x", baseText: "# site\n" })).status).toBe(
    400,
  );
  expect(studio.github.repository.commits.size).toBe(1);
});
