import { expect, test } from "vite-plus/test";
import { createTestStudio, testConfig } from "../../testing/studio.ts";

const signedIn = async (config = testConfig) => {
  const studio = createTestStudio(config);
  await studio.signIn();
  return studio;
};

const live = async (studio: Awaited<ReturnType<typeof signedIn>>, commit: string) =>
  (await studio.request(`/api/live?commit=${commit}`)).json();

test("the post is live when the site was built from its commit", async () => {
  const studio = await signedIn();
  const { repository } = studio.github;
  const ours = repository.commit({ "content/a.md": "a" });
  studio.github.siteVersion = { commit: ours };
  expect(await live(studio, ours)).toEqual({ status: "live" });
});

test("the post is live when the site was built from a later commit", async () => {
  const studio = await signedIn();
  const { repository } = studio.github;
  const ours = repository.commit({ "content/a.md": "a" });
  studio.github.siteVersion = { commit: repository.commit({ "README.md": "later" }) };
  expect(await live(studio, ours)).toEqual({ status: "live" });
});

test("the post is not live yet while the site is on an older commit", async () => {
  const studio = await signedIn();
  const { repository } = studio.github;
  studio.github.siteVersion = { commit: repository.head };
  const ours = repository.commit({ "content/a.md": "a" });
  expect(await live(studio, ours)).toEqual({ status: "waiting" });
});

test.each([
  ["a missing file", undefined],
  ["another shape", { sha: "abc" }],
  ["something that is not a commit", { commit: "latest" }],
])("%s as the version file is reported, not guessed", async (_name, version) => {
  const studio = await signedIn();
  studio.github.siteVersion = version;
  expect(await live(studio, studio.github.repository.head)).toMatchObject({ status: "unknown" });
});

test("a site commit that the repository does not know is reported", async () => {
  const studio = await signedIn();
  studio.github.siteVersion = { commit: "f".repeat(40) };
  expect(await live(studio, studio.github.repository.head)).toMatchObject({ status: "unknown" });
});

test("without a version file in the config there is nothing to check", async () => {
  const studio = await signedIn({ ...testConfig, site: { origin: "https://site.example" } });
  expect(await live(studio, studio.github.repository.head)).toMatchObject({ status: "unknown" });
});

test("only commit ids are accepted, and only with a session", async () => {
  const studio = createTestStudio();
  expect((await studio.request(`/api/live?commit=${"a".repeat(40)}`)).status).toBe(401);
  await studio.signIn();
  expect((await studio.request("/api/live?commit=../../user")).status).toBe(400);
});
