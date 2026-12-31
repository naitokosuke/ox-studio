import { Hono } from "hono";
import type { HonoEnv, StudioDeps } from "../../env.ts";
import { createGitHub } from "../github/client.ts";

export type LiveResult =
  | { status: "live" }
  | { status: "waiting" }
  | { status: "unknown"; reason: string };

const oidPattern = /^[0-9a-f]{40,64}$/;

export const liveRoutes = (deps: StudioDeps): Hono<HonoEnv> => {
  const app = new Hono<HonoEnv>();

  app.get("/api/live", async (context) => {
    const commit = context.req.query("commit") ?? "";
    const { origin, versionPath } = deps.config.site;
    if (!oidPattern.test(commit)) return context.json({ error: "This is not a commit" }, 400);
    const answer = (result: LiveResult) => context.json(result);
    if (versionPath === undefined) {
      return answer({ status: "unknown", reason: "The site has no version file configured." });
    }
    const deployed = await deps
      .fetch(`${origin}${versionPath}`, {
        headers: { accept: "application/json" },
        cache: "no-store",
      })
      .then(async (response) =>
        response.ok ? ((await response.json()) as { commit?: unknown }) : undefined,
      )
      .catch(() => undefined);
    const siteCommit = deployed?.commit;
    if (typeof siteCommit !== "string" || !oidPattern.test(siteCommit)) {
      return answer({
        status: "unknown",
        reason: `${origin}${versionPath} did not answer with {"commit": "<id>"}.`,
      });
    }
    if (siteCommit === commit) return answer({ status: "live" });
    const { owner, name } = deps.config.repository;
    const github = createGitHub(
      deps.config,
      deps.fetch,
      await context.get("session").accessToken(),
    );
    const compared = await github
      .rest<{ status: string }>(`/repos/${owner}/${name}/compare/${commit}...${siteCommit}`)
      .catch(() => undefined);
    if (compared === undefined) {
      return answer({ status: "unknown", reason: "The site's commit is not in the repository." });
    }
    return answer({
      status: compared.status === "ahead" || compared.status === "identical" ? "live" : "waiting",
    });
  });

  return app;
};
