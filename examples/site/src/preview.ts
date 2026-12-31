import { connectStudio } from "ox-studio/preview";
import { renderPost, showPost } from "./render.ts";

const files = import.meta.glob<string>("../content/**/*.{png,jpg,jpeg,webp,gif,svg}", {
  query: "?url",
  import: "default",
  eager: true,
});

const page = document.querySelector<HTMLElement>("#page");

connectStudio({
  studioOrigin: import.meta.env.VITE_STUDIO_ORIGIN ?? "http://localhost:4700",
  render: async ({ path, text, images }) => {
    const folder = `../${path.replace(/[^/]+$/, "")}`;
    const published = Object.entries(files)
      .filter(([file]) => file.startsWith(folder))
      .map(([file, url]) => [file.slice(folder.length), url] as const);
    const post = await renderPost(text);
    if (page !== null) showPost(page, post, new Map([...published, ...images]));
    return post.problems;
  },
});
