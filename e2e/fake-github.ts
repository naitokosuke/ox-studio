import { createServer } from "node:http";
import type { Server } from "node:http";
import { sampleContent } from "../src/testing/content.ts";
import { createFakeGitHub } from "../src/testing/github.ts";
import type { FakeGitHub } from "../src/testing/github.ts";

export const startFakeGitHub = async (
  port: number,
): Promise<{ github: FakeGitHub; server: Server }> => {
  const github = createFakeGitHub(sampleContent);
  github.users.set("writer", { id: 7, login: "writer" });
  github.users.set("stranger", { id: 8, login: "stranger" });
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        if (typeof value === "string") headers.set(name, value);
      }
      const hasBody = request.method !== "GET" && request.method !== "HEAD";
      void github
        .fetch(`http://localhost:${port}${request.url ?? "/"}`, {
          method: request.method ?? "GET",
          headers,
          ...(hasBody ? { body: body.toString("utf8") } : {}),
        })
        .then(async (answer) => {
          response.writeHead(answer.status, Object.fromEntries(answer.headers));
          response.end(Buffer.from(await answer.arrayBuffer()));
        });
    });
  });
  await new Promise<void>((resolve) => server.listen(port, resolve));
  return { github, server };
};
