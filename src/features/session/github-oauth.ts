import type { StudioConfig } from "../../config.ts";

export interface Tokens {
  accessToken: string;
  accessExpiresIn: number | undefined;
  refreshToken: string | undefined;
  refreshExpiresIn: number | undefined;
}

export interface GitHubUser {
  id: number;
  login: string;
}

export interface Client {
  id: string;
  secret: string;
}

export const authorizeUrl = (
  config: StudioConfig,
  input: { clientId: string; redirectUri: string; state: string; challenge: string },
): string => {
  const url = new URL("/login/oauth/authorize", config.github.url);
  url.search = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    state: input.state,
    code_challenge: input.challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
};

const requestTokens = async (
  config: StudioConfig,
  send: typeof fetch,
  client: Client,
  grant: Record<string, string>,
): Promise<Tokens | undefined> => {
  const response = await send(new URL("/login/oauth/access_token", config.github.url), {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: client.id,
      client_secret: client.secret,
      ...grant,
    }).toString(),
  });
  if (!response.ok) return undefined;
  const body: Record<string, unknown> = await response.json();
  if (typeof body.access_token !== "string") return undefined;
  return {
    accessToken: body.access_token,
    accessExpiresIn: typeof body.expires_in === "number" ? body.expires_in : undefined,
    refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : undefined,
    refreshExpiresIn:
      typeof body.refresh_token_expires_in === "number" ? body.refresh_token_expires_in : undefined,
  };
};

export const exchangeCode = (
  config: StudioConfig,
  send: typeof fetch,
  client: Client,
  input: { code: string; verifier: string; redirectUri: string },
): Promise<Tokens | undefined> =>
  requestTokens(config, send, client, {
    code: input.code,
    code_verifier: input.verifier,
    redirect_uri: input.redirectUri,
  });

export const refreshTokens = (
  config: StudioConfig,
  send: typeof fetch,
  client: Client,
  refreshToken: string,
): Promise<Tokens | undefined> =>
  requestTokens(config, send, client, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

export const fetchUser = async (
  config: StudioConfig,
  send: typeof fetch,
  accessToken: string,
): Promise<GitHubUser | undefined> => {
  const response = await send(`${config.github.apiUrl}/user`, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${accessToken}`,
      "user-agent": "ox-studio",
    },
  });
  if (!response.ok) return undefined;
  const body: Record<string, unknown> = await response.json();
  return typeof body.id === "number" && typeof body.login === "string"
    ? { id: body.id, login: body.login }
    : undefined;
};
