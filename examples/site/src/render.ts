import init, { transform, WasmParserOptions } from "@ox-content/wasm";
import { parse } from "yaml";

export interface Rendered {
  html: string;
  title: string;
  date: string;
  problems: { message: string; field?: string }[];
}

const frontmatterPattern = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m;

const readYaml = (text: string): Record<string, unknown> => {
  const yaml = frontmatterPattern.exec(text)?.[1];
  if (yaml === undefined) return {};
  try {
    const values: unknown = parse(yaml);
    return typeof values === "object" && values !== null ? (values as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

let ready: Promise<unknown> | undefined;

export const renderPost = async (text: string): Promise<Rendered> => {
  ready ??= init();
  await ready;
  const options = new WasmParserOptions();
  options.gfm = true;
  const result = transform(text, options) as { html: string; errors: string[] };
  const values = readYaml(text);
  const problems = result.errors.map((message) => ({ message }));
  const leftover = /::[a-z][\w-]*/.exec(result.html)?.[0];
  if (leftover !== undefined) {
    problems.push({ message: `${leftover} is not something this site can show` });
  }
  return {
    html: result.html,
    title: typeof values.title === "string" ? values.title : "",
    date: typeof values.date === "string" ? values.date : "",
    problems,
  };
};

export const showPost = (
  target: HTMLElement,
  post: Rendered,
  images: Map<string, string>,
): void => {
  const article = document.createElement("article");
  const heading = document.createElement("h1");
  heading.textContent = post.title;
  const date = document.createElement("p");
  date.className = "post-date";
  date.textContent = post.date;
  const body = document.createElement("div");
  body.innerHTML = post.html;
  for (const image of body.querySelectorAll("img")) {
    const name = decodeURI((image.getAttribute("src") ?? "").replace(/^\.\//, ""));
    const known = images.get(name);
    if (known !== undefined) image.src = known;
  }
  article.append(heading, date, body);
  target.replaceChildren(article);
};
