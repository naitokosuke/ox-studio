import { expect, test, vi } from "vite-plus/test";
import { connectStudio } from "../../preview.ts";
import { createPreviewLink } from "./link.ts";
import type { PreviewState } from "./link.ts";
import { protocolVersion } from "./protocol.ts";

const studioOrigin = "https://studio.example";
const siteOrigin = "https://site.example";

type Listener = (event: MessageEvent) => void;

const fakeWindow = () => {
  const listeners = new Set<Listener>();
  const sent: { data: unknown; target: string }[] = [];
  return {
    sent,
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
    postMessage: (data: unknown, target: string) => sent.push({ data, target }),
    deliver: (data: unknown, origin: string, source: unknown) => {
      for (const listener of listeners) listener({ data, origin, source } as MessageEvent);
    },
  };
};

const settle = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const post = (id: number, text = "text") => ({
  type: "ox-studio:post",
  version: protocolVersion,
  id,
  path: "content/a.md",
  text,
  images: [],
});

const site = (render = vi.fn(() => [{ message: "site says no" }])) => {
  const parent = fakeWindow();
  const own = { ...fakeWindow(), parent };
  connectStudio({ studioOrigin, render, window: own as unknown as Window });
  return { parent, own, render };
};

test("the site announces itself only to the Studio origin", () => {
  const { parent } = site();
  expect(parent.sent).toEqual([
    { data: { type: "ox-studio:ready", version: protocolVersion }, target: studioOrigin },
  ]);
});

test("the site renders a post from the Studio and answers with its problems", async () => {
  const { parent, own, render } = site();
  own.deliver(post(7), studioOrigin, parent);
  await settle();
  expect(render).toHaveBeenCalledWith({ path: "content/a.md", text: "text", images: new Map() });
  expect(parent.sent.at(-1)).toEqual({
    data: {
      type: "ox-studio:result",
      version: protocolVersion,
      id: 7,
      problems: [{ message: "site says no" }],
    },
    target: studioOrigin,
  });
});

test("the site ignores other origins, other windows and other versions", async () => {
  const { parent, own, render } = site();
  own.deliver(post(1), "https://evil.example", parent);
  own.deliver(post(2), studioOrigin, fakeWindow());
  own.deliver({ ...post(3), version: protocolVersion + 1 }, studioOrigin, parent);
  own.deliver({ type: "something-else" }, studioOrigin, parent);
  await settle();
  expect(render).not.toHaveBeenCalled();
  expect(parent.sent).toHaveLength(1);
});

test("a render that throws becomes a problem", async () => {
  const { parent, own } = site(
    vi.fn(() => {
      throw new Error("boom");
    }),
  );
  own.deliver(post(1), studioOrigin, parent);
  await settle();
  expect(parent.sent.at(-1)?.data).toMatchObject({
    id: 1,
    problems: [{ message: "The site could not show this post: Error: boom" }],
  });
});

test("a page that is not framed does nothing", () => {
  const own = fakeWindow();
  const alone = { ...own, parent: undefined as unknown };
  alone.parent = alone;
  connectStudio({ studioOrigin, render: () => [], window: alone as unknown as Window });
  expect(own.sent).toEqual([]);
});

const studio = () => {
  const host = fakeWindow();
  const frame = fakeWindow();
  const states: PreviewState[] = [];
  const link = createPreviewLink({
    host,
    frame: () => frame,
    siteOrigin,
    onChange: (state) => states.push(state),
  });
  return { host, frame, states, link };
};

test("the Studio waits for the site before it sends, then sends only to the site origin", () => {
  const { host, frame, states, link } = studio();
  link.send({ path: "content/a.md", text: "one", images: [] });
  expect(frame.sent).toEqual([]);
  host.deliver({ type: "ox-studio:ready", version: protocolVersion }, siteOrigin, frame);
  expect(states.at(-1)).toEqual({ status: "ready" });
  expect(frame.sent).toEqual([{ data: post(1, "one"), target: siteOrigin }]);
});

test("the Studio keeps the result of the text it sent last", () => {
  const { host, frame, states, link } = studio();
  host.deliver({ type: "ox-studio:ready", version: protocolVersion }, siteOrigin, frame);
  link.send({ path: "content/a.md", text: "one", images: [] });
  link.send({ path: "content/a.md", text: "two", images: [] });
  const result = (id: number) => ({
    type: "ox-studio:result",
    version: protocolVersion,
    id,
    problems: [{ message: `for ${id}` }],
  });
  host.deliver(result(1), siteOrigin, frame);
  expect(states.at(-1)?.checked).toBeUndefined();
  host.deliver(result(2), siteOrigin, frame);
  expect(states.at(-1)?.checked).toEqual({ text: "two", problems: [{ message: "for 2" }] });
});

test("the Studio ignores other origins and other windows", () => {
  const { host, frame, states } = studio();
  host.deliver(
    { type: "ox-studio:ready", version: protocolVersion },
    "https://evil.example",
    frame,
  );
  host.deliver({ type: "ox-studio:ready", version: protocolVersion }, siteOrigin, fakeWindow());
  expect(states).toEqual([]);
});

test("a site that speaks another version is reported and gets no post", () => {
  const { host, frame, states, link } = studio();
  link.send({ path: "content/a.md", text: "one", images: [] });
  host.deliver({ type: "ox-studio:ready", version: protocolVersion + 1 }, siteOrigin, frame);
  expect(states.at(-1)).toEqual({ status: "mismatch" });
  expect(frame.sent).toEqual([]);
});
