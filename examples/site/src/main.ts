import { renderPost, showPost } from "./render.ts";

const posts = import.meta.glob<string>("../content/**/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});
const files = import.meta.glob<string>("../content/**/*.{png,jpg,jpeg,webp,gif,svg}", {
  query: "?url",
  import: "default",
  eager: true,
});

const slugOf = (path: string): string =>
  path
    .replace("../content/", "")
    .replace(/\/index\.md$/, "")
    .replace(/\.md$/, "");

const page = document.querySelector<HTMLElement>("#page");
const slug = new URLSearchParams(location.search).get("post");
const entry = Object.entries(posts).find(([path]) => slugOf(path) === slug);

if (page !== null && entry !== undefined) {
  const folder = entry[0].replace(/[^/]+$/, "");
  const images = new Map(
    Object.entries(files)
      .filter(([path]) => path.startsWith(folder))
      .map(([path, url]) => [path.slice(folder.length), url]),
  );
  showPost(page, await renderPost(entry[1]), images);
} else if (page !== null) {
  const list = document.createElement("ul");
  for (const [path, text] of Object.entries(posts)) {
    const post = await renderPost(text);
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = `?post=${encodeURIComponent(slugOf(path))}`;
    link.textContent = post.title || slugOf(path);
    item.append(link, ` ${post.date}`);
    list.append(item);
  }
  page.replaceChildren(list);
}
