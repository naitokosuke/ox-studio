const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export type Files = Map<string, Uint8Array>;

export interface FakeRepository {
  head: string;
  commits: Map<string, { files: Files; message: string }>;
  commit: (changes: Record<string, string | Uint8Array | null>, message?: string) => string;
  text: (path: string, oid?: string) => string | undefined;
  beforeCommit: (() => void)[];
  aliases: Map<string, string>;
}

const hex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

export const blobSha = async (content: Uint8Array): Promise<string> =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-1", content as Uint8Array<ArrayBuffer>)));

export const createFakeRepository = (
  initial: Record<string, string | Uint8Array>,
): FakeRepository => {
  let count = 0;
  const repository: FakeRepository = {
    head: "",
    commits: new Map(),
    beforeCommit: [],
    aliases: new Map(),
    commit: (changes, message = "change") => {
      const files: Files = new Map(repository.commits.get(repository.head)?.files);
      for (const [path, content] of Object.entries(changes)) {
        if (content === null) files.delete(path);
        else files.set(path, typeof content === "string" ? encoder.encode(content) : content);
      }
      count += 1;
      const oid = count.toString(16).padStart(40, "0");
      repository.commits.set(oid, { files, message });
      repository.head = oid;
      return oid;
    },
    text: (path, oid = repository.head) => {
      const content = repository.commits.get(oid)?.files.get(path);
      return content === undefined ? undefined : decoder.decode(content);
    },
  };
  repository.commit(initial, "initial");
  return repository;
};

const blobOf = (content: Uint8Array | undefined): { text: string | null } | null => {
  if (content === undefined) return null;
  try {
    return { text: decoder.decode(content) };
  } catch {
    return { text: null };
  }
};

const fromBase64 = (text: string): Uint8Array =>
  Uint8Array.from(atob(text), (character) => character.codePointAt(0) ?? 0);

export const answerGraphql = async (
  repository: FakeRepository,
  query: string,
  variables: Record<string, unknown>,
): Promise<{ data?: unknown; errors?: { type: string; message: string }[] }> => {
  if (query.includes("query Head")) {
    const known = variables.ref === "refs/heads/main";
    return {
      data: { repository: { ref: known ? { target: { oid: repository.head } } : null } },
    };
  }
  if (query.includes("query Blobs")) {
    const files = repository.commits.get(repository.head)?.files ?? new Map<string, Uint8Array>();
    const bySha = new Map<string, Uint8Array>();
    for (const content of files.values()) bySha.set(await blobSha(content), content);
    const result: Record<string, unknown> = {};
    for (const match of query.matchAll(/(\w+): object\(oid: "([0-9a-f]+)"\)/g)) {
      result[match[1] ?? ""] = blobOf(bySha.get(match[2] ?? ""));
    }
    return { data: { repository: result } };
  }
  if (query.includes("query Post")) {
    const [oid = "", path = ""] = String(variables.file).split(":");
    const [, folder = ""] = String(variables.folder).split(":");
    const files = repository.commits.get(oid)?.files ?? new Map<string, Uint8Array>();
    const names = new Set<string>();
    for (const file of files.keys()) {
      if (!file.startsWith(`${folder}/`)) continue;
      const rest = file.slice(folder.length + 1);
      names.add(rest.includes("/") ? `${rest.split("/")[0] ?? ""}/` : rest);
    }
    const entries = [...names].map((name) =>
      name.endsWith("/") ? { name: name.slice(0, -1), type: "tree" } : { name, type: "blob" },
    );
    return {
      data: {
        repository: {
          file: blobOf(files.get(path)),
          folder: entries.length === 0 ? null : { entries },
        },
      },
    };
  }
  if (query.includes("mutation Commit")) {
    const input = variables.input as {
      branch: { repositoryNameWithOwner: string; branchName: string };
      expectedHeadOid: string;
      message: { headline: string };
      fileChanges: { additions?: { path: string; contents: string }[] };
    };
    repository.beforeCommit.shift()?.();
    if (input.expectedHeadOid !== repository.head) {
      return {
        errors: [
          {
            type: "STALE_DATA",
            message: `Expected branch to point to "${repository.head}" but it did not. Pull and try again.`,
          },
        ],
      };
    }
    const changes = Object.fromEntries(
      (input.fileChanges.additions ?? []).map((file) => [file.path, fromBase64(file.contents)]),
    );
    const oid = repository.commit(changes, input.message.headline);
    return {
      data: {
        createCommitOnBranch: {
          commit: { oid, url: `https://github.example/commit/${oid}` },
        },
      },
    };
  }
  return { errors: [{ type: "UNKNOWN", message: "The fake GitHub does not know this query" }] };
};

export const answerCompare = (
  repository: FakeRepository,
  base: string,
  head: string,
): { status: string } | undefined => {
  const order = [...repository.commits.keys()];
  const from = order.indexOf(base);
  const to = order.indexOf(repository.aliases.get(head) ?? head);
  if (from === -1 || to === -1) return undefined;
  if (to === from) return { status: "identical" };
  return { status: to > from ? "ahead" : "behind" };
};

export const answerTree = async (
  repository: FakeRepository,
  oid: string,
): Promise<{ tree: { path: string; type: string; sha: string }[] } | undefined> => {
  const files = repository.commits.get(oid)?.files;
  if (files === undefined) return undefined;
  const tree = await Promise.all(
    [...files].map(async ([path, content]) => ({
      path,
      type: "blob",
      sha: await blobSha(content),
    })),
  );
  return { tree };
};
