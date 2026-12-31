import assets from "virtual:ox-studio-app";
import { systemClock } from "./clock.ts";
import type { StudioConfig } from "./config.ts";
import type { StudioEnv } from "./env.ts";
import { createStudioApp } from "./studio.ts";

export type { StudioEnv } from "./env.ts";

export interface Studio {
  fetch: (request: Request, env: StudioEnv) => Promise<Response>;
}

export const createStudio = (config: StudioConfig): Studio => {
  const app = createStudioApp(
    { config, fetch: (input, init) => fetch(input, init), clock: systemClock },
    assets,
  );
  return { fetch: async (request, env) => app.fetch(request, env) };
};
