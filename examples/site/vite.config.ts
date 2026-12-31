import { execSync } from "node:child_process";
import { defineConfig } from "vite-plus";
import type { Plugin } from "vite-plus";

const commit = process.env.COMMIT_SHA ?? execSync("git rev-parse HEAD").toString().trim();
const body = JSON.stringify({ commit });

const versionFile = (): Plugin => ({
  name: "version-file",
  configureServer(server) {
    server.middlewares.use("/version.json", (_request, response) => {
      response.setHeader("content-type", "application/json");
      response.end(body);
    });
  },
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: body });
  },
});

export default defineConfig({
  plugins: [versionFile()],
  build: {
    rollupOptions: {
      input: ["index.html", "preview.html"],
    },
  },
});
