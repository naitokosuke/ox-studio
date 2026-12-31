import { isMap, isScalar, isSeq, parseDocument, stringify } from "yaml";
import type { Pair, Scalar } from "yaml";

export interface PostParts {
  open: string;
  yaml: string;
  close: string;
  body: string;
}

export type FieldValue = string | boolean | string[] | undefined;

export interface YamlError {
  message: string;
  line: number;
}

const openPattern = /^---[ \t]*\r?\n/;
const closePattern = /^---[ \t]*(?:\r?\n|$)/m;

export const splitPost = (text: string): PostParts | undefined => {
  const open = openPattern.exec(text)?.[0];
  if (open === undefined) return undefined;
  const rest = text.slice(open.length);
  const close = closePattern.exec(rest);
  if (close === null) return undefined;
  return {
    open,
    yaml: rest.slice(0, close.index),
    close: close[0],
    body: rest.slice(close.index + close[0].length),
  };
};

export const joinPost = (parts: PostParts): string =>
  parts.open + parts.yaml + parts.close + parts.body;

const lineEnding = (text: string): string => (text.includes("\r\n") ? "\r\n" : "\n");

export const fromTextarea = (value: string, original: string): string => {
  const unix = value.replaceAll("\r\n", "\n");
  return lineEnding(original) === "\r\n" ? unix.replaceAll("\n", "\r\n") : unix;
};

export const readFrontmatter = (
  text: string,
): { values: Record<string, unknown>; error?: YamlError } => {
  const parts = splitPost(text);
  if (parts === undefined) return { values: {} };
  const document = parseDocument(parts.yaml);
  const first = document.errors[0];
  if (first !== undefined) {
    return {
      values: {},
      error: {
        message: first.message.split("\n")[0] ?? first.message,
        line: (first.linePos?.[0].line ?? 1) + 1,
      },
    };
  }
  const values: unknown = document.toJS();
  if (values === null || values === undefined) return { values: {} };
  if (typeof values !== "object" || Array.isArray(values)) {
    return { values: {}, error: { message: "The frontmatter must be a list of keys", line: 2 } };
  }
  return { values: values as Record<string, unknown> };
};

const isEmpty = (value: FieldValue): boolean =>
  value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

const quoteStyle = (node: unknown): "PLAIN" | "QUOTE_DOUBLE" | "QUOTE_SINGLE" => {
  if (!isScalar(node)) return "PLAIN";
  const type = (node as Scalar).type;
  return type === "QUOTE_DOUBLE" || type === "QUOTE_SINGLE" ? type : "PLAIN";
};

const writePair = (name: string, value: FieldValue, previous: unknown): string => {
  const flow = isSeq(previous) && previous.flow === true;
  const multiline = typeof value === "string" && value.includes("\n");
  const written = stringify(value, {
    lineWidth: 0,
    defaultStringType: multiline ? "QUOTE_DOUBLE" : quoteStyle(previous),
    collectionStyle: flow ? "flow" : "any",
  }).replace(/\n$/, "");
  if (!Array.isArray(value) || flow) return `${name}: ${written}`;
  const items = written.split("\n").map((line) => `  ${line}`);
  return [`${name}:`, ...items].join("\n");
};

const endOfLine = (text: string, from: number): number => {
  const next = text.indexOf("\n", from);
  return next === -1 ? text.length : next + 1;
};

export const setField = (text: string, name: string, value: FieldValue): string => {
  const parts = splitPost(text);
  if (parts === undefined) {
    if (isEmpty(value) || value === false) return text;
    const eol = lineEnding(text);
    return `---${eol}${writePair(name, value, undefined).replaceAll("\n", eol)}${eol}---${eol}${text}`;
  }
  const eol = lineEnding(parts.open);
  const document = parseDocument(parts.yaml);
  if (document.errors.length > 0) throw new Error("The frontmatter cannot be read");
  const pairs: Pair[] = isMap(document.contents) ? document.contents.items : [];
  const pair = pairs.find((item) => isScalar(item.key) && item.key.value === name);
  const keyStart = pair !== undefined && isScalar(pair.key) ? pair.key.range?.[0] : undefined;

  if (pair === undefined || keyStart === undefined) {
    if (isEmpty(value) || value === false) return text;
    const gap = parts.yaml === "" || parts.yaml.endsWith("\n") ? "" : eol;
    const added = writePair(name, value, undefined).replaceAll("\n", eol) + eol;
    return joinPost({ ...parts, yaml: parts.yaml + gap + added });
  }

  const node = pair.value as { range?: [number, number, number] | null } | null;
  const valueEnd = node?.range?.[1] ?? endOfLine(parts.yaml, keyStart) - eol.length;
  const ownsLineEnd = parts.yaml.slice(keyStart, valueEnd).endsWith("\n");
  if (isEmpty(value)) {
    const lineEnd = ownsLineEnd ? valueEnd : endOfLine(parts.yaml, valueEnd);
    return joinPost({ ...parts, yaml: parts.yaml.slice(0, keyStart) + parts.yaml.slice(lineEnd) });
  }
  const written = writePair(name, value, pair.value).replaceAll("\n", eol);
  return joinPost({
    ...parts,
    yaml:
      parts.yaml.slice(0, keyStart) +
      written +
      (ownsLineEnd ? eol : "") +
      parts.yaml.slice(valueEnd),
  });
};

export const setBody = (text: string, body: string): string => {
  const parts = splitPost(text);
  return parts === undefined ? body : joinPost({ ...parts, body });
};

export const bodyOf = (text: string): string => splitPost(text)?.body ?? text;
