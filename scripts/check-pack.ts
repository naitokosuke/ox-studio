import { execFileSync } from "node:child_process";

const allowed = [
  /^package\.json$/,
  /^README\.md$/,
  /^LICENSE$/,
  /^dist\/[\w.-]+\.mjs$/,
  /^dist\/[\w.-]+\.d\.mts$/,
];
const required = [
  "package.json",
  "README.md",
  "LICENSE",
  "dist/index.mjs",
  "dist/index.d.mts",
  "dist/worker.mjs",
  "dist/worker.d.mts",
  "dist/preview.mjs",
  "dist/preview.d.mts",
];

const output = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
  encoding: "utf8",
});
const [report] = JSON.parse(output) as [{ files: { path: string }[]; size: number }];
const files = report.files.map((file) => file.path);
const unexpected = files.filter((file) => !allowed.some((pattern) => pattern.test(file)));
const missing = required.filter((file) => !files.includes(file));

console.log(files.join("\n"));
console.log(`${files.length} files, ${report.size} bytes packed`);
if (unexpected.length > 0) console.error(`not allowed in the package:\n${unexpected.join("\n")}`);
if (missing.length > 0) console.error(`missing from the package:\n${missing.join("\n")}`);
if (unexpected.length > 0 || missing.length > 0) process.exit(1);
