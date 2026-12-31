export const protocolVersion = 1;

export interface PreviewProblem {
  message: string;
  field?: string;
}

export interface PreviewImage {
  name: string;
  type: string;
  bytes: ArrayBuffer;
}

export interface ReadyMessage {
  type: "ox-studio:ready";
  version: number;
}

export interface PostMessage {
  type: "ox-studio:post";
  version: number;
  id: number;
  path: string;
  text: string;
  images: PreviewImage[];
}

export interface ResultMessage {
  type: "ox-studio:result";
  version: number;
  id: number;
  problems: PreviewProblem[];
}

const hasType = (data: unknown, type: string): data is Record<string, unknown> =>
  typeof data === "object" && data !== null && (data as { type?: unknown }).type === type;

export const isReady = (data: unknown): data is ReadyMessage =>
  hasType(data, "ox-studio:ready") && typeof data.version === "number";

export const isPost = (data: unknown): data is PostMessage =>
  hasType(data, "ox-studio:post") &&
  typeof data.version === "number" &&
  typeof data.id === "number" &&
  typeof data.path === "string" &&
  typeof data.text === "string" &&
  Array.isArray(data.images);

export const isResult = (data: unknown): data is ResultMessage =>
  hasType(data, "ox-studio:result") &&
  typeof data.version === "number" &&
  typeof data.id === "number" &&
  Array.isArray(data.problems);
