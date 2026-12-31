import { expect, test } from "vite-plus/test";
import { sampleContent } from "../../testing/content.ts";
import { createTestStudio } from "../../testing/studio.ts";

const path = "content/hello-world/index.md";
const original = sampleContent[path] ?? "";
const picture = Uint8Array.from({ length: 4000 }, (_, index) => (index * 7) % 256);

type Studio = ReturnType<typeof createTestStudio>;

const upload = (studio: Studio, name: string, bytes: Uint8Array = picture, type = "image/webp") =>
  studio.request(`/api/draft/image?path=${path}&name=${encodeURIComponent(name)}`, {
    method: "PUT",
    body: bytes as Uint8Array<ArrayBuffer>,
    headers: { "content-type": type },
  });

const publish = (studio: Studio, text: string) =>
  studio.request(`/api/publish?path=${path}`, {
    method: "POST",
    body: JSON.stringify({ text, baseText: original }),
    headers: { "content-type": "application/json" },
  });

const imageCount = (studio: Studio) =>
  studio.env.DB.prepare("SELECT count(*) AS n FROM draft_images").first<{ n: number }>();

const signedIn = async (): Promise<Studio> => {
  const studio = createTestStudio();
  await studio.signIn();
  return studio;
};

test("an image is kept with the draft and comes back byte for byte", async () => {
  const studio = await signedIn();
  expect(await (await upload(studio, "photo.webp")).json()).toEqual({ name: "photo.webp" });
  const opened = await (await studio.request(`/api/post?path=${path}`)).json();
  expect(opened).toMatchObject({ images: ["square.svg"], draftImages: ["photo.webp"] });
  const served = await studio.request(`/api/draft/image?path=${path}&name=photo.webp`);
  expect(served.headers.get("content-type")).toBe("image/webp");
  expect(new Uint8Array(await served.arrayBuffer())).toEqual(picture);
  expect(studio.github.repository.commits.size).toBe(1);
});

test("publishing commits the post and the images it uses in one commit, next to the post", async () => {
  const studio = await signedIn();
  const { repository } = studio.github;
  await upload(studio, "photo.webp");
  await upload(studio, "unused.webp");
  const text = `${original}\n![A photo](./photo.webp)\n`;
  expect(await (await publish(studio, text)).json()).toMatchObject({ status: "published" });
  expect(repository.commits.size).toBe(2);
  const files = repository.commits.get(repository.head)?.files;
  expect(files?.get("content/hello-world/photo.webp")).toEqual(picture);
  expect(files?.has("content/hello-world/unused.webp")).toBe(false);
  expect(repository.text(path)).toBe(text);
  expect(await imageCount(studio)).toEqual({ n: 0 });
});

test("an image that was never added still stops the post", async () => {
  const studio = await signedIn();
  await upload(studio, "photo.webp");
  const response = await publish(studio, `${original}\n![x](./other.webp)\n`);
  expect(response.status).toBe(422);
  expect(await imageCount(studio)).toEqual({ n: 1 });
});

test("discarding the draft drops its images", async () => {
  const studio = await signedIn();
  await upload(studio, "photo.webp");
  await studio.request(`/api/draft?path=${path}`, { method: "DELETE" });
  expect(await imageCount(studio)).toEqual({ n: 0 });
});

test.each([
  ["../evil.webp", picture, "image/webp", 400],
  ["Photo.WEBP", picture, "image/webp", 400],
  ["script.svg", picture, "image/svg+xml", 400],
  ["page.html", picture, "text/html", 400],
  ["photo.webp", picture, "text/html", 415],
  ["photo.webp", new Uint8Array(), "image/webp", 400],
  ["photo.webp", new Uint8Array(1_500_001), "image/webp", 413],
])("%s is refused", async (name, bytes, type, status) => {
  const studio = await signedIn();
  expect((await upload(studio, name, bytes, type)).status).toBe(status);
  expect(await imageCount(studio)).toEqual({ n: 0 });
});

test("images need a session", async () => {
  const studio = createTestStudio();
  expect((await upload(studio, "photo.webp")).status).toBe(401);
});
