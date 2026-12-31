import { defineStudioConfig, isPostPath } from "../src/config.ts";
import { createGitHub } from "../src/features/github/client.ts";
import { commitFiles, isStale } from "../src/features/github/commit.ts";
import { readBlobs, readHead, readPost, readTree } from "../src/features/github/repository.ts";

const [owner = "", name = "", branch = "", directory = "content"] = process.argv.slice(2);
const token = process.env.GITHUB_TOKEN ?? "";
if (owner === "" || name === "" || branch === "" || token === "") {
  throw new Error(
    "usage: GITHUB_TOKEN=… node github-smoke.ts <owner> <repo> <scratch-branch> [content-directory]",
  );
}

const config = defineStudioConfig({
  repository: { owner, name, branch },
  content: { directory },
  site: { origin: "https://example.com" },
  allowedUserIds: [1],
});
const github = createGitHub(config, fetch, token);
const check = (label: string, ok: boolean): void => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
  if (!ok) process.exitCode = 1;
};

const head = await readHead(github, config);
check("the head of the branch is read", /^[0-9a-f]{40}$/.test(head));
const tree = await readTree(github, config, head);
const posts = tree.filter((entry) => entry.type === "blob" && isPostPath(config, entry.path));
check(`posts are found in the tree (${posts.length})`, posts.length > 0);
const blobs = await readBlobs(
  github,
  config,
  posts.map((post) => post.sha),
);
check("every post's text is read by its blob id", blobs.size === posts.length);
const first = posts[0]?.path ?? "";
const opened = await readPost(github, config, first);
check(
  "a post opens with the same text as its blob",
  opened.text === blobs.get(posts[0]?.sha ?? ""),
);
const missing = await readPost(github, config, `${directory}/does-not-exist/index.md`);
check("a missing post opens empty", missing.text === undefined && missing.images.length === 0);

const path = `${directory}/smoke-test/index.md`;
const text = "---\ntitle: 煙テスト\r\ndate: 2026-12-31\n---\n\ntrailing spaces  \n\ttab\n";
const commit = await commitFiles(github, config, {
  expectedHeadOid: head,
  headline: "Add smoke-test",
  files: [{ path, content: new TextEncoder().encode(text) }],
});
check("a commit is created on the expected head", /^[0-9a-f]{40}$/.test(commit.oid));
const after = await readPost(github, config, path);
check("the new head is the commit", after.headOid === commit.oid);
check("the committed text comes back character for character", after.text === text);
const stale = await commitFiles(github, config, {
  expectedHeadOid: head,
  headline: "Must not land",
  files: [{ path, content: new TextEncoder().encode("overwritten") }],
}).then(
  () => "landed",
  (error: unknown) => (isStale(error) ? "stale" : `other: ${String(error)}`),
);
check(`a commit on an old head is refused as stale (${stale})`, stale === "stale");
check("the refused commit changed nothing", (await readPost(github, config, path)).text === text);

const compare = (base: string, to: string): Promise<{ status: string }> =>
  github.rest(`/repos/${owner}/${name}/compare/${base}...${to}`);
check("a later commit compares as ahead", (await compare(head, commit.oid)).status === "ahead");
check(
  "an earlier commit compares as behind",
  (await compare(commit.oid, head)).status === "behind",
);
