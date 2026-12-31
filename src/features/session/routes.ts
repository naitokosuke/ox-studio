import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { HonoEnv, StudioDeps } from "../../env.ts";
import { randomToken, sha256 } from "./crypto.ts";
import { authorizeUrl, exchangeCode, fetchUser } from "./github-oauth.ts";
import { cookieName, cookieOptions, createSession, endSession } from "./session.ts";

export const sessionRoutes = (deps: StudioDeps): Hono<HonoEnv> => {
  const app = new Hono<HonoEnv>();
  const redirectUri = (url: string): string => new URL("/auth/callback", url).toString();

  app.get("/auth/login", async (context) => {
    const state = randomToken();
    const verifier = randomToken();
    setCookie(
      context,
      cookieName(context, "studio_login"),
      `${state}.${verifier}`,
      cookieOptions(context, 600),
    );
    return context.redirect(
      authorizeUrl(deps.config, {
        clientId: context.env.GITHUB_CLIENT_ID,
        redirectUri: redirectUri(context.req.url),
        state,
        challenge: await sha256(verifier),
      }),
    );
  });

  app.get("/auth/callback", async (context) => {
    const name = cookieName(context, "studio_login");
    const [state, verifier] = (getCookie(context, name) ?? "").split(".");
    deleteCookie(context, name, { path: "/", secure: cookieOptions(context, 0).secure });
    const code = context.req.query("code");
    const sameState = state !== undefined && state !== "" && state === context.req.query("state");
    if (!sameState || verifier === undefined || code === undefined) {
      return context.redirect("/#signin=failed");
    }
    const tokens = await exchangeCode(
      deps.config,
      deps.fetch,
      { id: context.env.GITHUB_CLIENT_ID, secret: context.env.GITHUB_CLIENT_SECRET },
      { code, verifier, redirectUri: redirectUri(context.req.url) },
    );
    const user =
      tokens === undefined
        ? undefined
        : await fetchUser(deps.config, deps.fetch, tokens.accessToken);
    if (tokens === undefined || user === undefined) return context.redirect("/#signin=failed");
    if (!deps.config.allowedUserIds.includes(user.id)) return context.redirect("/#signin=denied");
    await createSession(context, deps, user, tokens);
    return context.redirect("/");
  });

  app.post("/auth/logout", async (context) => {
    await endSession(context);
    return context.body(null, 204);
  });

  return app;
};
