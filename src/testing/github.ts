import { answerCompare, answerGraphql, answerTree, createFakeRepository } from "./repository.ts";
import type { FakeRepository } from "./repository.ts";

export interface FakeGitHub {
  fetch: typeof fetch;
  users: Map<string, { id: number; login: string }>;
  requests: { url: string; body: URLSearchParams }[];
  codes: Map<string, { challenge: string; user: number }>;
  issued: number;
  refreshFails: boolean;
  signingInAs: string;
  repository: FakeRepository;
  queries: string[];
  siteVersion: unknown;
}

const json = (body: unknown, status = 200): Response => Response.json(body, { status }) as Response;

const challengeOf = async (verifier: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return btoa(String.fromCodePoint(...new Uint8Array(digest)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
};

export const createFakeGitHub = (files: Record<string, string | Uint8Array> = {}): FakeGitHub => {
  const github: FakeGitHub = {
    users: new Map(),
    requests: [],
    codes: new Map(),
    issued: 0,
    refreshFails: false,
    signingInAs: "writer",
    repository: createFakeRepository(files),
    queries: [],
    siteVersion: undefined,
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const headers = new Headers(init?.headers);
      if (url.pathname === "/login/oauth/access_token") {
        const body = new URLSearchParams(String(init?.body));
        github.requests.push({ url: url.toString(), body });
        if (body.get("client_secret") !== "client-secret") return json({ error: "bad_client" });
        const issue = (user: number): Response => {
          github.issued += 1;
          const accessToken = `access-${github.issued}`;
          const refreshToken = `refresh-${github.issued}`;
          const owner = [...github.users.values()].find((entry) => entry.id === user);
          if (owner !== undefined) github.users.set(accessToken, owner);
          github.codes.set(refreshToken, { challenge: "", user });
          return json({
            access_token: accessToken,
            expires_in: 28_800,
            refresh_token: refreshToken,
            refresh_token_expires_in: 15_897_600,
          });
        };
        if (body.get("grant_type") === "refresh_token") {
          const known = github.codes.get(body.get("refresh_token") ?? "");
          if (known === undefined || github.refreshFails)
            return json({ error: "bad_refresh_token" });
          github.codes.delete(body.get("refresh_token") ?? "");
          return issue(known.user);
        }
        const code = github.codes.get(body.get("code") ?? "");
        const verified =
          code !== undefined &&
          (await challengeOf(body.get("code_verifier") ?? "")) === code.challenge;
        if (code === undefined || !verified) return json({ error: "bad_verification_code" });
        github.codes.delete(body.get("code") ?? "");
        return issue(code.user);
      }
      if (url.pathname === "/login/oauth/authorize") {
        const user = github.users.get(github.signingInAs);
        const code = `code-${github.codes.size + 1}-${github.issued}`;
        github.codes.set(code, {
          challenge: url.searchParams.get("code_challenge") ?? "",
          user: user?.id ?? 0,
        });
        const back = new URL(url.searchParams.get("redirect_uri") ?? "");
        back.searchParams.set("code", code);
        back.searchParams.set("state", url.searchParams.get("state") ?? "");
        return new Response(null, { status: 302, headers: { location: back.toString() } });
      }
      if (url.pathname === "/user") {
        const token = (headers.get("authorization") ?? "").replace("Bearer ", "");
        const user = github.users.get(token);
        return user === undefined ? json({ message: "Bad credentials" }, 401) : json(user);
      }
      const signedIn = github.users.has(
        (headers.get("authorization") ?? "").replace("Bearer ", ""),
      );
      if (url.pathname === "/graphql") {
        if (!signedIn) return json({ message: "Bad credentials" }, 401);
        const body = JSON.parse(String(init?.body)) as {
          query: string;
          variables: Record<string, unknown>;
        };
        github.queries.push(body.query.trim().split("(")[0] ?? "");
        return json(await answerGraphql(github.repository, body.query, body.variables));
      }
      const tree = /^\/repos\/writer\/site\/git\/trees\/([0-9a-f]+)$/.exec(url.pathname);
      if (tree !== null) {
        const answer = signedIn ? await answerTree(github.repository, tree[1] ?? "") : undefined;
        return answer === undefined ? json({ message: "Not Found" }, 404) : json(answer);
      }
      const compare = /^\/repos\/writer\/site\/compare\/([0-9a-f]+)\.\.\.([0-9a-f]+)$/.exec(
        url.pathname,
      );
      if (compare !== null) {
        const answer = signedIn
          ? answerCompare(github.repository, compare[1] ?? "", compare[2] ?? "")
          : undefined;
        return answer === undefined ? json({ message: "Not Found" }, 404) : json(answer);
      }
      if (url.pathname === "/version.json") {
        return github.siteVersion === undefined
          ? json({ message: "Not Found" }, 404)
          : json(github.siteVersion);
      }
      return json({ message: "Not Found" }, 404);
    },
  };
  return github;
};
