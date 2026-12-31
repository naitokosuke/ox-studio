import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
const tag = process.env.TAG ?? "";

if (tag !== `v${version}`) {
  console.error(`The tag "${tag}" does not match the package version; expected "v${version}".`);
  process.exit(1);
}

console.log(`The tag ${tag} matches package.json.`);
