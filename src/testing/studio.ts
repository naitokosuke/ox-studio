import { defineStudioConfig } from "../config.ts";
import type { StudioConfigInput } from "../config.ts";
import type { StudioEnv } from "../env.ts";
import { createStudioApp } from "../studio.ts";
import { createTestDatabase } from "./d1.ts";
import { sampleContent } from "./content.ts";
import { createFakeGitHub } from "./github.ts";

export const origin = "https://studio.example";

export const testConfig: StudioConfigInput = {
  repository: { owner: "writer", name: "site", branch: "main" },
  content: { directory: "content", exclude: ["docs"] },
  site: { origin: "https://site.example", previewPath: "/preview", versionPath: "/version.json" },
  allowedUserIds: [7],
};

export const createTestStudio = (input: StudioConfigInput = testConfig) => {
  const github = createFakeGitHub(sampleContent);
  github.users.set("writer", { id: 7, login: "writer" });
  github.users.set("stranger", { id: 8, login: "stranger" });
  const time = { now: 1_800_000_000 };
  const env: StudioEnv = {
    DB: createTestDatabase(),
    GITHUB_CLIENT_ID: "client-id",
    GITHUB_CLIENT_SECRET: "client-secret",
  };
  const app = createStudioApp(
    { config: defineStudioConfig(input), fetch: github.fetch, clock: () => time.now },
    {
      "/index.html": {
        type: "text/html; charset=utf-8",
        body: "<!doctype html><title>Studio</title>",
      },
      "/assets/app.js": { type: "text/javascript; charset=utf-8", body: "export {}" },
    },
  );
  const cookies = new Map<string, string>();

  const request = async (
    path: string,
    init: { method?: string; body?: BodyInit; headers?: Record<string, string> } = {},
  ): Promise<Response> => {
    const method = init.method ?? "GET";
    const headers = new Headers(init.headers);
    if (cookies.size > 0) {
      headers.set("cookie", [...cookies].map(([name, value]) => `${name}=${value}`).join("; "));
    }
    if (method !== "GET" && !headers.has("origin")) headers.set("origin", origin);
    const response = await app.request(
      new URL(path, origin).toString(),
      { method, headers, ...(init.body === undefined ? {} : { body: init.body }) },
      env,
    );
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = cookie.split("; ");
      const [name = "", value = ""] = pair.split("=");
      const removed = value === "" || attributes.some((entry) => entry === "Max-Age=0");
      if (removed) cookies.delete(name);
      else cookies.set(name, value);
    }
    return response;
  };

  const signIn = async (who: "writer" | "stranger" = "writer"): Promise<Response> => {
    github.signingInAs = who;
    const login = await request("/auth/login");
    const consent = await github.fetch(login.headers.get("location") ?? "");
    const back = new URL(consent.headers.get("location") ?? "");
    return request(back.pathname + back.search);
  };

  return { app, env, github, time, cookies, request, signIn };
};
