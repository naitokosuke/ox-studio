import { isReady, isResult, protocolVersion } from "./protocol.ts";
import type { PostMessage, PreviewImage, PreviewProblem } from "./protocol.ts";

export interface PreviewState {
  status: "waiting" | "ready" | "mismatch";
  checked?: { text: string; problems: PreviewProblem[] };
}

export interface PreviewDraft {
  path: string;
  text: string;
  images: PreviewImage[];
}

export interface PreviewLink {
  send: (draft: PreviewDraft) => void;
  close: () => void;
}

interface Host {
  addEventListener: (type: "message", listener: (event: MessageEvent) => void) => void;
  removeEventListener: (type: "message", listener: (event: MessageEvent) => void) => void;
}

export const createPreviewLink = (options: {
  host: Host;
  frame: () => { postMessage: (message: unknown, targetOrigin: string) => void } | null;
  siteOrigin: string;
  onChange: (state: PreviewState) => void;
}): PreviewLink => {
  let state: PreviewState = { status: "waiting" };
  let latest: PreviewDraft | undefined;
  let sentId = 0;
  let sentText = "";

  const update = (next: PreviewState): void => {
    state = next;
    options.onChange(state);
  };

  const flush = (): void => {
    const target = options.frame();
    if (state.status !== "ready" || latest === undefined || target === null) return;
    sentId += 1;
    sentText = latest.text;
    const message: PostMessage = {
      type: "ox-studio:post",
      version: protocolVersion,
      id: sentId,
      ...latest,
    };
    target.postMessage(message, options.siteOrigin);
  };

  const listen = (event: MessageEvent): void => {
    if (event.origin !== options.siteOrigin || event.source !== options.frame()) return;
    const message: unknown = event.data;
    if (isReady(message)) {
      update({ status: message.version === protocolVersion ? "ready" : "mismatch" });
      flush();
      return;
    }
    if (isResult(message) && message.version === protocolVersion && message.id === sentId) {
      update({ status: "ready", checked: { text: sentText, problems: message.problems } });
    }
  };

  options.host.addEventListener("message", listen);
  return {
    send: (draft) => {
      latest = draft;
      flush();
    },
    close: () => options.host.removeEventListener("message", listen),
  };
};
