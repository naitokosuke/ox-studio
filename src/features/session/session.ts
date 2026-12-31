import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { HonoEnv, StudioDeps } from "../../env.ts";
import { randomToken, seal, sha256, unseal } from "./crypto.ts";
import { refreshTokens } from "./github-oauth.ts";
import type { GitHubUser, Tokens } from "./github-oauth.ts";

export interface Session {
  userId: number;
  login: string;
  accessToken: () => Promise<string>;
}

interface Row {
  id: string;
  user_id: number;
  login: string;
  access_token: string;
  access_expires_at: number | null;
  refresh_token: string | null;
  refresh_expires_at: number | null;
}

type StudioContext = Context<HonoEnv>;

const halfYear = 60 * 60 * 24 * 182;

const isSecure = (context: StudioContext): boolean =>
  new URL(context.req.url).protocol === "https:";

export const cookieName = (context: StudioContext, name: string): string =>
  isSecure(context) ? `__Host-${name}` : name;

export const cookieOptions = (context: StudioContext, maxAge: number) =>
  ({
    path: "/",
    httpOnly: true,
    secure: isSecure(context),
    sameSite: "Lax",
    maxAge,
  }) as const;

const expiry = (now: number, seconds: number | undefined): number | null =>
  seconds === undefined ? null : now + seconds;

export const createSession = async (
  context: StudioContext,
  deps: StudioDeps,
  user: GitHubUser,
  tokens: Tokens,
): Promise<void> => {
  const secret = randomToken();
  const now = deps.clock();
  await context.env.DB.prepare(
    `INSERT INTO sessions
      (id, user_id, login, access_token, access_expires_at, refresh_token, refresh_expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      await sha256(secret),
      user.id,
      user.login,
      await seal(secret, tokens.accessToken),
      expiry(now, tokens.accessExpiresIn),
      tokens.refreshToken === undefined ? null : await seal(secret, tokens.refreshToken),
      expiry(now, tokens.refreshExpiresIn),
      now,
    )
    .run();
  setCookie(
    context,
    cookieName(context, "studio_session"),
    secret,
    cookieOptions(context, tokens.refreshExpiresIn ?? halfYear),
  );
};

const readRow = (context: StudioContext, id: string): Promise<Row | null> =>
  context.env.DB.prepare("SELECT * FROM sessions WHERE id = ?").bind(id).first<Row>();

const removeRow = async (context: StudioContext, id: string): Promise<void> => {
  await context.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
};

export const endSession = async (context: StudioContext): Promise<void> => {
  const name = cookieName(context, "studio_session");
  const secret = getCookie(context, name);
  if (secret !== undefined) await removeRow(context, await sha256(secret));
  deleteCookie(context, name, { path: "/", secure: isSecure(context) });
};

const refresh = async (
  context: StudioContext,
  deps: StudioDeps,
  secret: string,
  row: Row,
): Promise<string | undefined> => {
  if (row.refresh_token === null) return undefined;
  const tokens = await refreshTokens(
    deps.config,
    deps.fetch,
    { id: context.env.GITHUB_CLIENT_ID, secret: context.env.GITHUB_CLIENT_SECRET },
    await unseal(secret, row.refresh_token),
  );
  const now = deps.clock();
  if (tokens === undefined) {
    const current = await readRow(context, row.id);
    const renewedElsewhere =
      current !== null &&
      current.access_expires_at !== null &&
      current.access_expires_at > now + 60;
    return renewedElsewhere ? unseal(secret, current.access_token) : undefined;
  }
  await context.env.DB.prepare(
    `UPDATE sessions SET access_token = ?, access_expires_at = ?, refresh_token = ?, refresh_expires_at = ?
      WHERE id = ?`,
  )
    .bind(
      await seal(secret, tokens.accessToken),
      expiry(now, tokens.accessExpiresIn),
      tokens.refreshToken === undefined
        ? row.refresh_token
        : await seal(secret, tokens.refreshToken),
      tokens.refreshToken === undefined
        ? row.refresh_expires_at
        : expiry(now, tokens.refreshExpiresIn),
      row.id,
    )
    .run();
  return tokens.accessToken;
};

export class SignedOutError extends Error {}

export const readSession = async (
  context: StudioContext,
  deps: StudioDeps,
): Promise<Session | undefined> => {
  const secret = getCookie(context, cookieName(context, "studio_session"));
  if (secret === undefined) return undefined;
  const row = await readRow(context, await sha256(secret));
  if (row === null) return undefined;
  const now = deps.clock();
  const refreshEnded = row.refresh_expires_at !== null && row.refresh_expires_at <= now;
  const accessEnded = row.access_expires_at !== null && row.access_expires_at <= now + 60;
  const cannotContinue = accessEnded && (row.refresh_token === null || refreshEnded);
  if (cannotContinue || !deps.config.allowedUserIds.includes(row.user_id)) {
    await removeRow(context, row.id);
    return undefined;
  }
  let token: Promise<string> | undefined;
  const load = async (): Promise<string> => {
    if (!accessEnded) return unseal(secret, row.access_token);
    const renewed = await refresh(context, deps, secret, row);
    if (renewed !== undefined) return renewed;
    await removeRow(context, row.id);
    throw new SignedOutError("The GitHub sign-in has ended");
  };
  return {
    userId: row.user_id,
    login: row.login,
    accessToken: () => (token ??= load()),
  };
};
