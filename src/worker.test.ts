import { expect, test } from "vite-plus/test";
import { createStudio } from "./worker.ts";

test("the health endpoint answers", async () => {
  const response = await createStudio().fetch(new Request("https://studio.example/api/health"), {});
  expect(await response.json()).toEqual({ ok: true });
});
