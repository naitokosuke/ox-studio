import assets from "virtual:ox-studio-app";
import { systemClock } from "./clock.ts";
import { defineStudioConfig } from "./config.ts";
import type { StudioConfigInput } from "./config.ts";
import type { StudioEnv } from "./env.ts";
import { createStudioApp } from "./studio.ts";

export type { StudioConfigInput } from "./config.ts";

export interface StudioBindings {
  DB: unknown;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
}

export interface Studio {
  fetch: (request: Request, env: StudioBindings) => Promise<Response>;
}

export const createStudio = (config: StudioConfigInput): Studio => {
  const app = createStudioApp(
    {
      config: defineStudioConfig(config),
      fetch: (input, init) => fetch(input, init),
      clock: systemClock,
    },
    assets,
  );
  return { fetch: async (request, env) => app.fetch(request, env as StudioEnv) };
};
