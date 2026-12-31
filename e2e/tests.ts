import type { Browser, BrowserContext, Page } from "playwright";
import type { FakeGitHub } from "../src/testing/github.ts";

export interface Kit {
  page: Page;
  context: BrowserContext;
  browser: Browser;
  github: FakeGitHub;
}

const expectText = async (page: Page, text: string): Promise<void> => {
  await page.getByText(text, { exact: false }).first().waitFor({ timeout: 10_000 });
};

export const signIn = async ({ page, github }: Kit, who = "writer"): Promise<void> => {
  github.signingInAs = who;
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in with GitHub" }).click();
};

export const tests: Record<string, (kit: Kit) => Promise<void>> = {
  "an allowed writer signs in and out": async (kit) => {
    await signIn(kit);
    await expectText(kit.page, "writer");
    const cookies = await kit.context.cookies();
    const session = cookies.find((cookie) => cookie.name === "studio_session");
    if (session?.httpOnly !== true) throw new Error("the session cookie must be HttpOnly");
    const visible = await kit.page.evaluate(() => document.cookie + JSON.stringify(localStorage));
    if (visible.includes("access-")) throw new Error("a token is visible to the page");
    await kit.page.getByRole("button", { name: "Sign out" }).click();
    await kit.page.getByRole("link", { name: "Sign in with GitHub" }).waitFor();
  },
  "someone who is not allowed is told so": async (kit) => {
    await signIn(kit, "stranger");
    await expectText(kit.page, "This GitHub account is not allowed to use this Studio.");
  },
};
