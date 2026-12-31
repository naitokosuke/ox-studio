import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "ox-studio-e2e",
    compatibilityDate: "2026-12-01",
    entrypoint: "./src/index.ts",
    env: {
      DB: bindings.d1({ name: "ox-studio-e2e" }),
      GITHUB_CLIENT_ID: bindings.text("client-id"),
      GITHUB_CLIENT_SECRET: bindings.secret(),
    },
  },
});
