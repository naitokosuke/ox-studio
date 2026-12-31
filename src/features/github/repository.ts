import type { StudioConfig } from "../../config.ts";
import { GitHubError } from "./client.ts";
import type { GitHub } from "./client.ts";

export interface TreeEntry {
  path: string;
  type: string;
  sha: string;
}

const imagePattern = /\.(?:png|jpe?g|gif|webp|avif|svg)$/i;

export const isImageName = (name: string): boolean => imagePattern.test(name);

export const folderOf = (path: string): string => path.slice(0, path.lastIndexOf("/"));

export const readHead = async (github: GitHub, config: StudioConfig): Promise<string> => {
  const data = await github.graphql<{
    repository: { ref: { target: { oid: string } } | null } | null;
  }>(
    `query Head($owner: String!, $name: String!, $ref: String!) {
      repository(owner: $owner, name: $name) { ref(qualifiedName: $ref) { target { oid } } }
    }`,
    {
      owner: config.repository.owner,
      name: config.repository.name,
      ref: `refs/heads/${config.repository.branch}`,
    },
  );
  const oid = data.repository?.ref?.target.oid;
  if (oid === undefined) {
    throw new GitHubError(
      `The branch ${config.repository.branch} of ${config.repository.owner}/${config.repository.name} cannot be read. Check that the GitHub App is installed on the repository.`,
      404,
    );
  }
  return oid;
};

export const readTree = async (
  github: GitHub,
  config: StudioConfig,
  oid: string,
): Promise<TreeEntry[]> => {
  const { owner, name } = config.repository;
  const data = await github.rest<{ tree: TreeEntry[] }>(
    `/repos/${owner}/${name}/git/trees/${oid}?recursive=1`,
  );
  return data.tree;
};

export const readBlobs = async (
  github: GitHub,
  config: StudioConfig,
  shas: string[],
): Promise<Map<string, string>> => {
  const texts = new Map<string, string>();
  const safe = shas.filter((sha) => /^[0-9a-f]{40,64}$/.test(sha));
  for (let start = 0; start < safe.length; start += 50) {
    const chunk = safe.slice(start, start + 50);
    const fields = chunk.map(
      (sha, index) => `b${index}: object(oid: "${sha}") { ... on Blob { text } }`,
    );
    const data = await github.graphql<{
      repository: Record<string, { text?: string | null } | null>;
    }>(
      `query Blobs($owner: String!, $name: String!) {
        repository(owner: $owner, name: $name) { ${fields.join(" ")} }
      }`,
      { owner: config.repository.owner, name: config.repository.name },
    );
    chunk.forEach((sha, index) => {
      const text = data.repository[`b${index}`]?.text;
      if (typeof text === "string") texts.set(sha, text);
    });
  }
  return texts;
};

export interface PostAtHead {
  headOid: string;
  text: string | undefined;
  images: string[];
}

export const readPost = async (
  github: GitHub,
  config: StudioConfig,
  path: string,
  at?: string,
): Promise<PostAtHead> => {
  const headOid = at ?? (await readHead(github, config));
  const data = await github.graphql<{
    repository: {
      file: { text?: string | null } | null;
      folder: { entries?: { name: string; type: string }[] } | null;
    };
  }>(
    `query Post($owner: String!, $name: String!, $file: String!, $folder: String!) {
      repository(owner: $owner, name: $name) {
        file: object(expression: $file) { ... on Blob { text } }
        folder: object(expression: $folder) { ... on Tree { entries { name type } } }
      }
    }`,
    {
      owner: config.repository.owner,
      name: config.repository.name,
      file: `${headOid}:${path}`,
      folder: `${headOid}:${folderOf(path)}`,
    },
  );
  const text = data.repository.file?.text;
  const entries = data.repository.folder?.entries ?? [];
  return {
    headOid,
    text: typeof text === "string" ? text : undefined,
    images: entries
      .filter((entry) => entry.type === "blob" && isImageName(entry.name))
      .map((entry) => entry.name),
  };
};
