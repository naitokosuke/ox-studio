import type { StudioConfig } from "../../config.ts";
import { GitHubError } from "./client.ts";
import type { GitHub } from "./client.ts";

export interface FileChange {
  path: string;
  content: Uint8Array;
}

export interface Commit {
  oid: string;
  url: string;
}

export const toBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCodePoint(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
};

export const isStale = (error: unknown): boolean =>
  error instanceof GitHubError &&
  (error.kinds.includes("STALE_DATA") || /expected branch to point to/i.test(error.message));

export const commitFiles = async (
  github: GitHub,
  config: StudioConfig,
  input: { expectedHeadOid: string; headline: string; files: FileChange[] },
): Promise<Commit> => {
  const data = await github.graphql<{ createCommitOnBranch: { commit: Commit } }>(
    `mutation Commit($input: CreateCommitOnBranchInput!) {
      createCommitOnBranch(input: $input) { commit { oid url } }
    }`,
    {
      input: {
        branch: {
          repositoryNameWithOwner: `${config.repository.owner}/${config.repository.name}`,
          branchName: config.repository.branch,
        },
        expectedHeadOid: input.expectedHeadOid,
        message: { headline: input.headline },
        fileChanges: {
          additions: input.files.map((file) => ({
            path: file.path,
            contents: toBase64(file.content),
          })),
        },
      },
    },
  );
  return data.createCommitOnBranch.commit;
};
