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
  "the list shows the posts and opens one": async (kit) => {
    await signIn(kit);
    const items = kit.page.locator(".posts li");
    await items.first().waitFor();
    const titles = await items.locator(".post-title").allTextContents();
    if (titles.join("|") !== "Hello, world|A single file post|broken") {
      throw new Error(`unexpected list: ${titles.join("|")}`);
    }
    await expectText(kit.page, "draft");
    await kit.page.getByRole("link", { name: /Hello, world/ }).click();
    await kit.page.waitForURL("**/edit?path=content%2Fhello-world%2Findex.md");
    await kit.page.goBack();
    await items.first().waitFor();
  },
  "a new post needs a usable name": async (kit) => {
    await signIn(kit);
    const name = kit.page.getByLabel("New post");
    await name.fill("Not A Slug");
    await expectText(kit.page, "Use lowercase letters, digits and hyphens.");
    await name.fill("hello-world");
    await expectText(kit.page, "A post with this name already exists.");
    await name.fill("brand-new");
    await kit.page.getByRole("button", { name: "Create" }).click();
    await kit.page.waitForURL("**/edit?path=content%2Fbrand-new%2Findex.md");
  },
  "someone who is not allowed is told so": async (kit) => {
    await signIn(kit, "stranger");
    await expectText(kit.page, "This GitHub account is not allowed to use this Studio.");
  },
};
