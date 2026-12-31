import { expect, test } from "vite-plus/test";
import { imageName } from "./convert.ts";
import { imageNamePattern } from "./store.ts";

test.each([
  ["IMG 1234.HEIC", "img-1234.webp"],
  ["写真.png", "image.webp"],
  ["../../etc/passwd.jpg", "etc-passwd.webp"],
  ["", "image.webp"],
  [`${"long-".repeat(30)}.png`, "long-long-long-long-long-long-long-long.webp"],
])("%j becomes the safe name %s", (original, expected) => {
  const name = imageName(original, "webp", new Set());
  expect(name).toBe(expected);
  expect(name).toMatch(imageNamePattern);
});

test("a taken name gets a number", () => {
  expect(imageName("photo.png", "webp", new Set(["photo.webp", "photo-2.webp"]))).toBe(
    "photo-3.webp",
  );
});
