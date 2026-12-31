import { isPost, protocolVersion } from "./features/preview/protocol.ts";
import type { PreviewProblem, ReadyMessage, ResultMessage } from "./features/preview/protocol.ts";

export type { PreviewProblem } from "./features/preview/protocol.ts";

export interface PreviewPost {
  path: string;
  text: string;
  images: Map<string, string>;
}

export interface ConnectOptions {
  studioOrigin: string;
  render: (post: PreviewPost) => Promise<PreviewProblem[] | void> | PreviewProblem[] | void;
  window?: Window;
}

export const connectStudio = (options: ConnectOptions): (() => void) => {
  const own = options.window ?? window;
  const studio = own.parent;
  if (studio === own) return () => {};
  let urls: string[] = [];

  const listen = (event: MessageEvent): void => {
    if (event.origin !== options.studioOrigin || event.source !== studio) return;
    const message: unknown = event.data;
    if (!isPost(message) || message.version !== protocolVersion) return;
    for (const url of urls) URL.revokeObjectURL(url);
    const images = new Map(
      message.images.map((image) => [
        image.name,
        URL.createObjectURL(new Blob([image.bytes], { type: image.type })),
      ]),
    );
    urls = [...images.values()];
    const answer = (problems: PreviewProblem[]): void => {
      const result: ResultMessage = {
        type: "ox-studio:result",
        version: protocolVersion,
        id: message.id,
        problems,
      };
      studio.postMessage(result, options.studioOrigin);
    };
    Promise.resolve()
      .then(() => options.render({ path: message.path, text: message.text, images }))
      .then(
        (problems) => answer(problems ?? []),
        (error: unknown) =>
          answer([{ message: `The site could not show this post: ${String(error)}` }]),
      );
  };

  own.addEventListener("message", listen);
  const ready: ReadyMessage = { type: "ox-studio:ready", version: protocolVersion };
  studio.postMessage(ready, options.studioOrigin);
  return () => own.removeEventListener("message", listen);
};
