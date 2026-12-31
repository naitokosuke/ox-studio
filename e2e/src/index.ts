import { defineStudioConfig } from "ox-studio";
import { createStudio } from "ox-studio/worker";

export default createStudio(
  defineStudioConfig({
    title: "Example Studio",
    repository: { owner: "writer", name: "site", branch: "main" },
    content: { directory: "content", exclude: ["docs"] },
    site: {
      origin: "http://localhost:4600",
      previewPath: "/preview.html",
      versionPath: "/version.json",
    },
    allowedUserIds: Array.from({ length: 60 }, (_, index) => 101 + index),
    fields: [
      { name: "title", type: "string", required: true },
      { name: "description", type: "text" },
      { name: "date", type: "date", required: true },
      { name: "tags", type: "list" },
      { name: "draft", type: "boolean" },
    ],
    linkCard: '::link-card{url="{url}"}\n::',
    github: {
      url: "http://localhost:4801",
      apiUrl: "http://localhost:4801",
      graphqlUrl: "http://localhost:4801/graphql",
    },
  }),
);
