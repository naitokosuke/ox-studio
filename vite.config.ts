import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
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
    ignorePatterns: ["**/*.vue", "dist/**", ".app/**", "node_modules/**"],
  },
});

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
};

const embedApp = () => ({
  name: "ox-studio-app",
  resolveId: (id: string) => (id === "virtual:ox-studio-app" ? "\0ox-studio-app" : undefined),
  load: (id: string) => {
    if (id !== "\0ox-studio-app") return undefined;
    const root = ".app";
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
      (file) => types[extname(file)] !== undefined,
    );
    const assets = Object.fromEntries(
      files.map((file) => [
        `/${file.replaceAll("\\", "/")}`,
        { type: types[extname(file)], body: readFileSync(join(root, file), "utf8") },
      ]),
    );
    return `export default ${JSON.stringify(assets)};`;
  },
});

export default defineConfig({
  ...vize,
  build: {
    outDir: ".app",
    emptyOutDir: true,
  },
  pack: {
    entry: { index: "src/index.ts", worker: "src/worker.ts", preview: "src/preview.ts" },
    outDir: "dist",
    clean: true,
    plugins: [embedApp()],
  },
});
