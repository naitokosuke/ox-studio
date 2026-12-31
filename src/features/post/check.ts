import { Temporal } from "temporal-polyfill-lite";
import type { Field } from "../../config.ts";
import { bodyOf, readFrontmatter } from "./frontmatter.ts";

export interface Problem {
  message: string;
  field?: string;
  line?: number;
}

const isRealDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  try {
    Temporal.PlainDate.from(value, { overflow: "reject" });
    return true;
  } catch {
    return false;
  }
};

const checkField = (field: Field, value: unknown): string | undefined => {
  const label = field.label ?? field.name;
  const missing =
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0);
  if (missing) return field.required ? `${label} is missing` : undefined;
  if (field.type === "string" || field.type === "text") {
    return typeof value === "string" ? undefined : `${label} must be text`;
  }
  if (field.type === "date") {
    return typeof value === "string" && isRealDate(value)
      ? undefined
      : `${label} must be a real date written as YYYY-MM-DD`;
  }
  if (field.type === "boolean") {
    return typeof value === "boolean" ? undefined : `${label} must be true or false`;
  }
  return Array.isArray(value) && value.every((item) => typeof item === "string")
    ? undefined
    : `${label} must be a list of text`;
};

const fencePattern = /^ {0,3}(`{3,}|~{3,})/;
const imagePattern = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'(][^)]*)?\)/g;

export const localImages = (text: string): string[] => {
  const found = new Set<string>();
  let fence: string | undefined;
  for (const line of bodyOf(text).split(/\r?\n/)) {
    const marker = fencePattern.exec(line)?.[1];
    if (fence !== undefined) {
      if (marker !== undefined && marker[0] === fence[0] && marker.length >= fence.length)
        fence = undefined;
      continue;
    }
    if (marker !== undefined) {
      fence = marker;
      continue;
    }
    for (const match of line.matchAll(imagePattern)) {
      const target = match[1] ?? "";
      if (/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(target)) continue;
      found.add(decodeURI(target.replace(/^\.\//, "").replace(/[?#].*$/, "")));
    }
  }
  return [...found];
};

export const checkPost = (input: {
  text: string;
  fields: Field[];
  images?: string[];
}): Problem[] => {
  const problems: Problem[] = [];
  const { values, error } = readFrontmatter(input.text);
  if (error === undefined) {
    for (const field of input.fields) {
      const message = checkField(field, values[field.name]);
      if (message !== undefined) problems.push({ field: field.name, message });
    }
  } else {
    problems.push({
      message: `The frontmatter is not valid YAML: ${error.message}`,
      line: error.line,
    });
  }
  if (input.images !== undefined) {
    const known = new Set(input.images);
    for (const name of localImages(input.text)) {
      if (!known.has(name))
        problems.push({ message: `The image ${name} does not exist next to the post` });
    }
  }
  return problems;
};
