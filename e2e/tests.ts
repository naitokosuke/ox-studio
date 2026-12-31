import type { Browser, BrowserContext, Page } from "playwright";
import type { OpenedPost } from "../src/features/post-list/routes.ts";
import { sampleContent } from "../src/testing/content.ts";
import type { FakeGitHub } from "../src/testing/github.ts";

export interface Kit {
  page: Page;
  context: BrowserContext;
  browser: Browser;
  github: FakeGitHub;
  who: string;
}

const expectText = async (page: Page, text: string): Promise<void> => {
  await page.getByText(text, { exact: false }).first().waitFor({ timeout: 10_000 });
};

export const signIn = async ({ page, github, who }: Kit, as = who): Promise<void> => {
  github.signingInAs = as;
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in with GitHub" }).click();
};

const helloPath = "content/hello-world/index.md";
export const siteCommit = "c".repeat(40);

const openPost = async (kit: Kit, title: string): Promise<void> => {
  await signIn(kit);
  await kit.page.getByRole("link", { name: new RegExp(title) }).click();
  await kit.page.getByLabel("Body").waitFor();
};

const readPost = (page: Page, path: string): Promise<OpenedPost> =>
  page.evaluate(
    async (target) => (await fetch(`/api/post?path=${encodeURIComponent(target)}`)).json(),
    path,
  );

export const tests: Record<string, (kit: Kit) => Promise<void>> = {
  "an allowed writer signs in and out": async (kit) => {
    await signIn(kit);
    await expectText(kit.page, kit.who);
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
  "a post that is opened and left alone stores nothing": async (kit) => {
    await openPost(kit, "Hello, world");
    await kit.page.waitForTimeout(1500);
    await expectText(kit.page, "No changes");
    const opened = await readPost(kit.page, helloPath);
    if (opened.draft !== null) throw new Error("a draft was stored without an edit");
    if (kit.github.repository.text(helloPath) !== sampleContent[helloPath]) {
      throw new Error("the repository changed");
    }
  },
  "an edited title is saved as a draft, survives a reload and changes one line": async (kit) => {
    await openPost(kit, "Hello, world");
    await kit.page.getByLabel("title").fill("Hello again");
    await expectText(kit.page, "Draft saved");
    await kit.page.reload();
    await kit.page.getByLabel("Body").waitFor();
    const title = await kit.page.getByLabel("title").inputValue();
    if (title !== "Hello again") throw new Error(`the title came back as ${title}`);
    const opened = await readPost(kit.page, helloPath);
    const before = (opened.text ?? "").split("\n");
    const after = (opened.draft?.text ?? "").split("\n");
    const changed = before.filter((line, index) => line !== after[index]);
    if (before.length !== after.length || changed.join("|") !== "title: Hello, world") {
      throw new Error(`unexpected change: ${changed.join("|")}`);
    }
    kit.page.once("dialog", (dialog) => void dialog.accept());
    await kit.page.getByRole("button", { name: "Discard draft" }).click();
    await expectText(kit.page, "No changes");
    if ((await readPost(kit.page, helloPath)).draft !== null)
      throw new Error("the draft is still there");
  },
  "the preview shows unsaved text as the site renders it": async (kit) => {
    await openPost(kit, "Hello, world");
    const frame = kit.page.frameLocator("iframe[title=Preview]");
    await frame.getByRole("heading", { name: "Hello, world" }).waitFor();
    await kit.page.getByLabel("title").fill("Seen in the preview");
    await kit.page.getByLabel("Body").fill("A new **bold** body\n\n![square](./square.svg)\n");
    await frame.getByRole("heading", { name: "Seen in the preview" }).waitFor();
    await frame.locator("strong", { hasText: "bold" }).waitFor();
    const loaded = await frame
      .locator("img")
      .evaluate((image: HTMLImageElement) => image.naturalWidth > 0);
    if (!loaded) throw new Error("the published image did not show in the preview");
  },
  "problems are named, both the Studio's and the site's": async (kit) => {
    await openPost(kit, "Hello, world");
    await kit.page.getByLabel("title").fill("");
    await expectText(kit.page, "title is missing");
    await kit.page
      .getByLabel("date")
      .fill("2026-02-31")
      .catch(() => undefined);
    const body = kit.page.getByLabel("Body");
    await body.fill("![gone](./gone.png)\n\n::unknown-thing\n");
    await expectText(kit.page, "The image gone.png does not exist next to the post");
    await expectText(kit.page, "::unknown-thing is not something this site can show");
  },
  "broken frontmatter is explained and can be repaired as text": async (kit) => {
    await openPost(kit, "broken");
    await expectText(kit.page, "The frontmatter is not valid YAML");
    if (!(await kit.page.getByLabel("title").isDisabled())) throw new Error("fields should be off");
    await kit.page.locator("summary").click();
    await kit.page
      .getByRole("textbox", { name: "Frontmatter as text" })
      .fill('title: "now closed"\ndate: 2026-01-06');
    await kit.page.getByLabel("title").waitFor({ state: "visible" });
    const title = await kit.page.getByLabel("title").inputValue();
    if (title !== "now closed") throw new Error(`the title reads ${title}`);
    await expectText(kit.page, "Draft saved");
    const opened = await readPost(kit.page, "content/broken/index.md");
    const expected = '---\ntitle: "now closed"\ndate: 2026-01-06\n---\n\nBroken frontmatter.\n';
    if (opened.draft?.text !== expected) throw new Error(`draft: ${opened.draft?.text ?? ""}`);
  },
  "a pasted address on an empty line becomes a link card": async (kit) => {
    await openPost(kit, "A single file post");
    const body = kit.page.getByLabel("Body");
    await body.fill("");
    await body.evaluate((area: HTMLTextAreaElement) => {
      const data = new DataTransfer();
      data.setData("text/plain", "https://example.com/page");
      area.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    const value = await body.inputValue();
    if (value !== '::link-card{url="https://example.com/page"}\n::')
      throw new Error(`body: ${value}`);
  },
  "edits made offline are kept in the browser and saved when the Studio is back": async (kit) => {
    await openPost(kit, "Hello, world");
    await kit.context.setOffline(true);
    await kit.page.getByLabel("Body").fill("written on a train\n");
    await expectText(kit.page, "Kept in this browser");
    await kit.context.setOffline(false);
    await kit.page.evaluate(() => dispatchEvent(new Event("online")));
    await expectText(kit.page, "Draft saved");
    const opened = await readPost(kit.page, helloPath);
    if (!(opened.draft?.text ?? "").endsWith("written on a train\n")) throw new Error("not saved");
  },
  "a new post starts with today's date as a draft and appears in the list": async (kit) => {
    await signIn(kit);
    await kit.page.getByLabel("New post").fill("fresh-post");
    await kit.page.getByRole("button", { name: "Create" }).click();
    await kit.page.getByLabel("Body").waitFor();
    const date = await kit.page.getByLabel("date").inputValue();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`date: ${date}`);
    if (!(await kit.page.getByLabel("draft").isChecked())) throw new Error("not a draft");
    await kit.page.getByLabel("title").fill("Fresh post");
    await expectText(kit.page, "Draft saved");
    await kit.page.getByRole("link", { name: "Posts" }).click();
    await kit.page.getByRole("link", { name: /Fresh post/ }).waitFor();
    await expectText(kit.page, "not published");
  },
  "the list and the editor fit a phone": async (kit) => {
    await kit.page.setViewportSize({ width: 360, height: 740 });
    await openPost(kit, "Hello, world");
    const overflow = () =>
      kit.page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
    if ((await overflow()) > 0) throw new Error("the editor is wider than the phone");
    await kit.page.getByRole("tab", { name: /Preview/ }).click();
    await kit.page
      .frameLocator("iframe[title=Preview]")
      .getByRole("heading", { name: "Hello, world" })
      .waitFor();
    if (await kit.page.getByLabel("Body").isVisible()) throw new Error("the body should be hidden");
    if ((await overflow()) > 0) throw new Error("the preview is wider than the phone");
    await kit.page.getByRole("tab", { name: "Write" }).click();
    await kit.page.getByLabel("Body").waitFor();
    await kit.page.getByRole("link", { name: "Posts" }).click();
    await kit.page.locator(".posts li").first().waitFor();
    if ((await overflow()) > 0) throw new Error("the list is wider than the phone");
    const small = await kit.page.evaluate(
      () =>
        [...document.querySelectorAll("button, a.button, input")].filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && box.height < 44;
        }).length,
    );
    if (small > 0) throw new Error(`${small} controls are shorter than 44px`);
  },
  "publishing writes one commit that holds exactly the edited text": async (kit) => {
    await openPost(kit, "Hello, world");
    const publish = kit.page.getByRole("button", { name: "Publish" });
    if (!(await publish.isDisabled())) throw new Error("an untouched post can be published");
    await kit.page.getByLabel("title").fill("Hello, 世界");
    await publish.click();
    await expectText(kit.page, "Published to main as");
    await expectText(kit.page, "No changes");
    const { repository } = kit.github;
    const expected = (sampleContent[helloPath] ?? "").replace(
      "title: Hello, world",
      "title: Hello, 世界",
    );
    if (repository.text(helloPath) !== expected) throw new Error("the repository holds other text");
    if (repository.commits.size !== 2) throw new Error(`${repository.commits.size} commits`);
    if ((await readPost(kit.page, helloPath)).draft !== null) throw new Error("the draft stayed");
  },
  "a post with problems cannot be published": async (kit) => {
    await openPost(kit, "Hello, world");
    await kit.page.getByLabel("title").fill("");
    await expectText(kit.page, "Fix the problems before publishing.");
    if (!(await kit.page.getByRole("button", { name: "Publish" }).isDisabled())) {
      throw new Error("a post without a title can be published");
    }
    await kit.page.getByLabel("title").fill("Back");
    await kit.page.getByLabel("Body").fill("::unknown-thing\n");
    await expectText(kit.page, "Fix the problems before publishing.");
    if (kit.github.repository.commits.size !== 1) throw new Error("something was committed");
  },
  "a post that changed elsewhere shows both versions and keeps the one chosen": async (kit) => {
    const { repository } = kit.github;
    const theirs = (sampleContent[helloPath] ?? "").replace("The first post.", "Edited on GitHub.");
    await openPost(kit, "Hello, world");
    await kit.page.getByLabel("Body").fill("Edited in the Studio.\n");
    repository.commit({ [helloPath]: theirs });
    await kit.page.getByRole("button", { name: "Publish", exact: true }).click();
    const conflict = kit.page.getByRole("alertdialog", { name: "Conflict" });
    await conflict.getByText("Edited on GitHub.").waitFor();
    await conflict.getByText("Edited in the Studio.").waitFor();
    if (repository.text(helloPath) !== theirs) throw new Error("the conflict overwrote the post");
    await conflict.getByRole("button", { name: "Publish mine over it" }).click();
    await expectText(kit.page, "Published to main as");
    if (!(repository.text(helloPath) ?? "").endsWith("Edited in the Studio.\n")) {
      throw new Error("mine was not published");
    }
  },
  "choosing the published version drops the draft": async (kit) => {
    const { repository } = kit.github;
    const theirs = (sampleContent[helloPath] ?? "").replace("The first post.", "Edited on GitHub.");
    await openPost(kit, "Hello, world");
    await kit.page.getByLabel("Body").fill("Edited in the Studio.\n");
    repository.commit({ [helloPath]: theirs });
    await kit.page.getByRole("button", { name: "Publish", exact: true }).click();
    await kit.page.getByRole("button", { name: "Use the published one and drop mine" }).click();
    await expectText(kit.page, "No changes");
    const body = await kit.page.getByLabel("Body").inputValue();
    if (!body.includes("Edited on GitHub.")) throw new Error(`body: ${body}`);
    if (repository.text(helloPath) !== theirs) throw new Error("the repository changed");
    if ((await readPost(kit.page, helloPath)).draft !== null) throw new Error("the draft stayed");
  },
  "an added image is shrunk, loses its location data, shows in the preview and is published next to the post":
    async (kit) => {
      await openPost(kit, "Hello, world");
      const photo = await kit.page.evaluate(async () => {
        const canvas = new OffscreenCanvas(3000, 1500);
        const context = canvas.getContext("2d");
        if (context !== null) {
          context.fillStyle = "#2563eb";
          context.fillRect(0, 0, 3000, 1500);
        }
        const jpeg = new Uint8Array(
          await (await canvas.convertToBlob({ type: "image/jpeg" })).arrayBuffer(),
        );
        const note = new TextEncoder().encode("Exif\0\0GPS-LOCATION-35.6812N-139.7671E");
        const segment = new Uint8Array([
          0xff,
          0xe1,
          (note.length + 2) >> 8,
          (note.length + 2) & 0xff,
          ...note,
        ]);
        return [...jpeg.slice(0, 2), ...segment, ...jpeg.slice(2)];
      });
      await kit.page.getByLabel("Body").focus();
      await kit.page.locator("input[type=file]").setInputFiles({
        name: "My Photo.JPG",
        mimeType: "image/jpeg",
        buffer: Buffer.from(photo),
      });
      const body = kit.page.getByLabel("Body");
      await kit.page.waitForFunction(() =>
        [...document.querySelectorAll("textarea")].some((area) =>
          area.value.includes("![](./my-photo.webp)"),
        ),
      );
      const frame = kit.page.frameLocator("iframe[title=Preview]");
      await frame.locator('img[src^="blob:"]').waitFor();
      const width = await frame
        .locator('img[src^="blob:"]')
        .evaluate(async (image: HTMLImageElement) => {
          await image.decode();
          return image.naturalWidth;
        });
      if (width !== 1280) throw new Error(`the preview image is ${width}px wide`);
      void body;
      await kit.page.getByRole("button", { name: "Publish", exact: true }).click();
      await expectText(kit.page, "Published to main as");
      const { repository } = kit.github;
      const files = repository.commits.get(repository.head)?.files;
      const stored = files?.get("content/hello-world/my-photo.webp");
      if (stored === undefined) throw new Error("the image is not next to the post");
      if (repository.commits.size !== 2)
        throw new Error("the image and the post are not one commit");
      const header = new TextDecoder("latin1").decode(stored.slice(0, 12));
      if (!header.startsWith("RIFF") || !header.endsWith("WEBP"))
        throw new Error("not a WebP file");
      if (new TextDecoder("latin1").decode(stored).includes("GPS-LOCATION")) {
        throw new Error("the location data is still in the image");
      }
      if (stored.length >= photo.length) throw new Error("the image did not get smaller");
      await kit.page.reload();
      await kit.page.getByLabel("Body").waitFor();
      await kit.page
        .frameLocator("iframe[title=Preview]")
        .getByRole("heading", { name: "Hello, world" })
        .waitFor();
      await expectText(kit.page, "No changes");
    },
  "after publishing, the Studio says when the site is live": async (kit) => {
    await openPost(kit, "Hello, world");
    await kit.page.getByLabel("Body").fill("Soon live.\n");
    await kit.page.getByRole("button", { name: "Publish", exact: true }).click();
    await expectText(kit.page, "Waiting for the site to deploy…");
    kit.github.repository.aliases.set(siteCommit, kit.github.repository.head);
    await kit.page.getByText("Live on").waitFor({ timeout: 15_000 });
  },
  "someone who is not allowed is told so": async (kit) => {
    await signIn(kit, "stranger");
    await expectText(kit.page, "This GitHub account is not allowed to use this Studio.");
  },
};
