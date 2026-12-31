import { expect, test } from "vite-plus/test";
import { createTestStudio, origin } from "../../testing/studio.ts";
import { seal, unseal } from "./crypto.ts";

test("signing in starts at GitHub with a PKCE challenge and no secret in the address", async () => {
  const studio = createTestStudio();
  const response = await studio.request("/auth/login");
  const target = new URL(response.headers.get("location") ?? "");
  expect(response.status).toBe(302);
  expect(target.origin + target.pathname).toBe("https://github.com/login/oauth/authorize");
  expect(Object.fromEntries(target.searchParams)).toMatchObject({
    client_id: "client-id",
    redirect_uri: `${origin}/auth/callback`,
    code_challenge_method: "S256",
  });
  expect(target.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
  expect(target.toString()).not.toContain("client-secret");
  const cookie = response.headers.getSetCookie()[0] ?? "";
  expect(cookie).toMatch(
    /^__Host-studio_login=.*; Max-Age=600; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
  );
});

test("an allowed writer gets a session whose token never reaches the browser or the database in the clear", async () => {
  const studio = createTestStudio();
  const callback = await studio.signIn();
  expect(callback.headers.get("location")).toBe("/");
  expect(callback.headers.getSetCookie().join("\n")).toMatch(
    /__Host-studio_session=[\w-]{43}; Max-Age=15897600; Path=\/; HttpOnly; Secure; SameSite=Lax/,
  );
  const session = await studio.request("/api/session");
  const body = await session.text();
  expect(session.status).toBe(200);
  expect(JSON.parse(body)).toMatchObject({
    user: { id: 7, login: "writer" },
    config: { repository: { owner: "writer", name: "site", branch: "main" } },
  });
  expect(body).not.toContain("access-1");
  expect(body).not.toContain("allowedUserIds");
  const row =
    await studio.env.DB.prepare("SELECT * FROM sessions").first<Record<string, unknown>>();
  expect(JSON.stringify(row)).not.toContain("access-1");
  expect(JSON.stringify(row)).not.toContain("refresh-1");
  expect(row?.id).not.toBe(studio.cookies.get("__Host-studio_session"));
});

test("the code is exchanged with the verifier that matches the challenge", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  const exchange = studio.github.requests[0]?.body;
  expect(exchange?.get("redirect_uri")).toBe(`${origin}/auth/callback`);
  expect(exchange?.get("code_verifier")).toMatch(/^[\w-]{43}$/);
});

test("someone who is not on the list is turned away without a session", async () => {
  const studio = createTestStudio();
  const callback = await studio.signIn("stranger");
  expect(callback.headers.get("location")).toBe("/#signin=denied");
  expect((await studio.request("/api/session")).status).toBe(401);
  expect(await studio.env.DB.prepare("SELECT count(*) AS n FROM sessions").first()).toEqual({
    n: 0,
  });
});

test("a callback with another state is refused", async () => {
  const studio = createTestStudio();
  await studio.request("/auth/login");
  studio.github.codes.set("code-1", { challenge: "", user: 7 });
  studio.github.requests.length = 0;
  const callback = await studio.request("/auth/callback?code=code-1&state=forged");
  expect(callback.headers.get("location")).toBe("/#signin=failed");
  expect(studio.github.requests).toEqual([]);
});

test("without a session the API answers 401", async () => {
  const studio = createTestStudio();
  const response = await studio.request("/api/session");
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "Sign in first", title: "Studio" });
});

test("an expired token is renewed with the refresh token", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  studio.time.now += 28_800;
  expect((await studio.request("/api/session")).status).toBe(200);
  expect(studio.github.requests).toHaveLength(1);
});

test("a session that can no longer be renewed ends", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  studio.time.now += 15_897_600;
  expect((await studio.request("/api/session")).status).toBe(401);
  expect(await studio.env.DB.prepare("SELECT count(*) AS n FROM sessions").first()).toEqual({
    n: 0,
  });
});

test("signing out removes the session", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  expect((await studio.request("/auth/logout", { method: "POST" })).status).toBe(204);
  expect(studio.cookies.has("__Host-studio_session")).toBe(false);
  expect(await studio.env.DB.prepare("SELECT count(*) AS n FROM sessions").first()).toEqual({
    n: 0,
  });
});

test("a request that changes something from another site is refused", async () => {
  const studio = createTestStudio();
  await studio.signIn();
  const response = await studio.request("/auth/logout", {
    method: "POST",
    headers: { origin: "https://evil.example" },
  });
  expect(response.status).toBe(403);
  expect((await studio.request("/api/session")).status).toBe(200);
});

test("the screen is served with a policy that only frames the site", async () => {
  const studio = createTestStudio();
  const page = await studio.request("/posts/anything");
  expect(await page.text()).toContain("<title>Studio</title>");
  expect(page.headers.get("content-security-policy")).toContain("frame-src https://site.example;");
  expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  const script = await studio.request("/assets/app.js");
  expect(script.headers.get("cache-control")).toContain("immutable");
});

test("a sealed value opens only with the same secret", async () => {
  const secret = "c2VjcmV0LXNlY3JldC1zZWNyZXQtc2VjcmV0LXNlY3JldA";
  const sealed = await seal(secret, "token");
  expect(sealed).not.toContain("token");
  expect(await unseal(secret, sealed)).toBe("token");
  await expect(unseal("b3RoZXItc2VjcmV0LW90aGVyLXNlY3JldC1vdGhlcg", sealed)).rejects.toThrow();
});
