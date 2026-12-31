import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { sampleContent } from "../src/testing/content.ts";
import { createFakeRepository } from "../src/testing/repository.ts";
import { startFakeGitHub } from "./fake-github.ts";
import { siteCommit, tests } from "./tests.ts";

const studio = "http://localhost:4700";
const here = import.meta.dirname;

const start = (cwd: string, command: string, args: string[]): ChildProcess =>
  spawn(command, args, {
    cwd,
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, COMMIT_SHA: siteCommit },
  });

const waitFor = async (url: string): Promise<void> => {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const ok = await fetch(url).then(
      () => true,
      () => false,
    );
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${url} did not start`);
};

writeFileSync(`${here}/.dev.vars`, 'GITHUB_CLIENT_SECRET="client-secret"\n');
rmSync(`${here}/.cloudflare`, { recursive: true, force: true });
const { github, server } = await startFakeGitHub(4801);
const processes = [
  start(`${here}/../examples/site`, "node_modules/.bin/vp", [
    "dev",
    "--port",
    "4600",
    "--strictPort",
  ]),
  start(here, "node_modules/.bin/cf", ["dev"]),
];
let failed = 0;
try {
  await Promise.all([waitFor("http://localhost:4600/"), waitFor(studio)]);
  const browser = await chromium.launch();
  const only = process.argv[2];
  let number = 0;
  const shots = process.env.SHOTS;
  for (const [name, run] of Object.entries(tests)) {
    number += 1;
    if (only !== undefined && !name.includes(only)) continue;
    const who = `writer-${number}`;
    github.users.set(who, { id: 100 + number, login: who });
    github.repository = createFakeRepository(sampleContent);
    github.repository.aliases.set(siteCommit, github.repository.head);
    const context = await browser.newContext({ baseURL: studio });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    try {
      await run({ page, context, github, browser, who });
      if (shots !== undefined) await page.screenshot({ path: `${shots}/${number}.png` });
      if (errors.length > 0) throw new Error(`page errors: ${errors.join("; ")}`);
      console.log(`ok   ${name}`);
    } catch (error) {
      failed += 1;
      console.log(`FAIL ${name}\n${String(error)}`);
      await page.screenshot({ path: `${here}/failure.png` }).catch(() => undefined);
    }
    await context.close();
  }
  await browser.close();
} finally {
  for (const child of processes) child.kill();
  server.close();
}
console.log(failed === 0 ? "all passed" : `${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
