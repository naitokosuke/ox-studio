import type { StudioConfig } from "../../config.ts";

export class GitHubError extends Error {
  readonly status: number;
  readonly kinds: string[];

  constructor(message: string, status: number, kinds: string[] = []) {
    super(message);
    this.status = status;
    this.kinds = kinds;
  }
}

export interface GitHub {
  graphql: <T>(query: string, variables: Record<string, unknown>) => Promise<T>;
  rest: <T>(path: string) => Promise<T>;
}

const headers = (token: string): Record<string, string> => ({
  accept: "application/vnd.github+json",
  authorization: `Bearer ${token}`,
  "content-type": "application/json",
  "user-agent": "ox-studio",
  "x-github-api-version": "2022-11-28",
});

export const createGitHub = (config: StudioConfig, send: typeof fetch, token: string): GitHub => ({
  graphql: async <T>(query: string, variables: Record<string, unknown>): Promise<T> => {
    const response = await send(config.github.graphqlUrl, {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify({ query, variables }),
    });
    const body: { data?: T; errors?: { message: string; type?: string }[]; message?: string } =
      await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new GitHubError(body.message ?? "GitHub refused the request", response.status);
    }
    if (body.errors !== undefined && body.errors.length > 0) {
      throw new GitHubError(
        body.errors.map((error) => error.message).join("; "),
        response.status,
        body.errors.map((error) => error.type ?? ""),
      );
    }
    if (body.data === undefined) throw new GitHubError("GitHub sent no data", response.status);
    return body.data;
  },
  rest: async <T>(path: string): Promise<T> => {
    const response = await send(`${config.github.apiUrl}${path}`, { headers: headers(token) });
    const body: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = (body as { message?: string }).message ?? "GitHub refused the request";
      throw new GitHubError(message, response.status);
    }
    return body as T;
  },
});
