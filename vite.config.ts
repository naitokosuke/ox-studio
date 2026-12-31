import { vitePlusConfig } from "@vizejs/vite-plugin/vite-plus";
import { defineConfig } from "vite-plus";

const vize = await vitePlusConfig({
  vue: {
    linter: {
      preset: "opinionated",
      typeAware: true,
      crossFile: true,
      ruleOptions: {
        "vue/html-self-closing": { html: { void: "always" } },
      },
    },
  },
  fmt: {
    ignorePatterns: ["**/*.vue", "dist/**", "node_modules/**"],
  },
});

export default defineConfig({
  ...vize,
  build: {
    outDir: "dist/app",
    emptyOutDir: true,
  },
  pack: {
    entry: { index: "src/index.ts", worker: "src/worker.ts", preview: "src/preview.ts" },
    outDir: "dist",
    clean: false,
  },
});
