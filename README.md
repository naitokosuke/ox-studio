# ox-studio

A Git-based content editor for sites built with [Ox Content](https://ox-content.dev). Writers sign in with GitHub, edit Markdown posts in the browser, see them rendered by the site itself, and publish each post as one commit.

ox-studio runs as its own Cloudflare Worker on its own address. It never renders Markdown: the site does, on a preview page that the Studio frames. What the writer sees is what the site will show.

## What it does

- Lists the posts of one content folder and creates new ones
- Edits the body and the frontmatter fields you configure, and leaves every other character of the file alone
- Shows the unsaved post as the site renders it, and lists the problems the site reports
- Saves drafts as you type, in D1; while offline they stay in the browser and are sent later
- Shrinks added images, re-encodes them as WebP (which drops location data) and commits them next to the post
- Stops a post with broken YAML, a missing required field, an impossible date or a missing image before it is saved, and says why
- Publishes with one commit; if the post changed on GitHub meanwhile, it shows both versions and lets the writer choose
- Tells the writer when the published commit is live on the site
- Works on a phone

## How it fits together

There are three parts, and each has one job.

- The site (yours, built with Ox Content) adds one preview page that calls `connectStudio` from `ox-studio/preview`
- The Studio Worker (a small project of yours) calls `createStudio` from `ox-studio/worker` with a config
- A GitHub App (yours) lets writers sign in and lets the Studio read and write the content of one repository

The Studio and the site must be on different origins, for example `studio.example.com` and `example.com`. The Studio holds the right to write to your repository; keeping the site's pages out of that origin keeps them away from it.

## Requirements

- A site whose posts are Markdown files in one folder of a GitHub repository, either `<folder>/<name>/index.md` or `<folder>/<name>.md`
- A Cloudflare account (Workers and D1)
- Node.js 22.14 or later

## Set up

### The preview page on the site

Install the package in the site and add a page, for example at `/preview`, that renders a post the same way your post page does.

```sh
npm install ox-studio
```

```ts
import { connectStudio } from "ox-studio/preview";

connectStudio({
  studioOrigin: "https://studio.example.com",
  render: async ({ path, text, images }) => {
    const { html, problems } = await renderWithOxContent(text);
    document.querySelector("#post").innerHTML = html;
    for (const image of document.querySelectorAll("#post img")) {
      const added = images.get(image.getAttribute("src").replace(/^\.\//, ""));
      if (added !== undefined) image.src = added;
    }
    return problems;
  },
});
```

`render` receives the following.

- `path` is the path of the post in the repository, such as `content/hello/index.md`
- `text` is the whole file, frontmatter included, exactly as it would be committed
- `images` maps the file name of each image that is not published yet to a `blob:` address you can use as `src`

Return a list of `{ message, field? }` for anything the site cannot show, for example a component it does not know. An empty list means the post is fine. A post with problems cannot be published.

The page answers only the `studioOrigin` you pass, and only when it is framed by it. If the site sends a `Content-Security-Policy` with `frame-ancestors`, or `X-Frame-Options`, allow the Studio's origin for this page. Keep the page out of search engines with `<meta name="robots" content="noindex" />`.

`examples/site` in the repository is a complete small site that does this.

### The version file on the site (optional)

To let the Studio say when a published post is live, make the site serve a JSON file with the commit it was built from.

```json
{ "commit": "0123456789abcdef0123456789abcdef01234567" }
```

Write it at build time, for example from `git rev-parse HEAD` or the commit variable of your build service, and set `site.versionPath` to its path.

### The GitHub App

Create a GitHub App under the account that owns the repository: Settings, Developer settings, GitHub Apps, New GitHub App.

- GitHub App name: anything, for example `example-studio`
- Homepage URL: the address of the Studio
- Callback URL: `https://studio.example.com/auth/callback`
- Expire user authorization tokens: leave on
- Request user authorization (OAuth) during installation: leave off
- Enable Device Flow: leave off
- Webhook: turn Active off
- Repository permissions: Contents, Read and write (Metadata becomes Read-only by itself); nothing else
- Where can this GitHub App be installed: Only on this account

After creating it, do the following.

- Copy the Client ID
- Generate a new client secret and copy it; it is shown once
- Install the app (Install App in the sidebar) on the account, choosing Only select repositories and the one repository with your content

Writers are allowed by their numeric GitHub user id, not by name. Find an id at `https://api.github.com/users/<login>` (the `id` field).

### The Studio Worker

Create a new folder with four files.

`package.json`

```json
{
  "name": "example-studio",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "cf dev",
    "deploy": "cf deploy"
  },
  "dependencies": {
    "ox-studio": "^0.1.0"
  },
  "devDependencies": {
    "@cloudflare/vite-plugin": "^2.2.3",
    "cf": "^1.4.0",
    "vite": "^8.0.0"
  }
}
```

`vite.config.ts`

```ts
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [cloudflare()] });
```

`cloudflare.config.ts`

```ts
import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "example-studio",
    domains: ["studio.example.com"],
    compatibilityDate: "2026-12-01",
    entrypoint: "./src/index.ts",
    env: {
      DB: bindings.d1({ name: "example-studio" }),
      GITHUB_CLIENT_ID: bindings.text("the client id of your GitHub App"),
      GITHUB_CLIENT_SECRET: bindings.secret(),
    },
  },
});
```

`src/index.ts`

```ts
import { createStudio } from "ox-studio/worker";

export default createStudio({
  title: "Example Studio",
  repository: { owner: "you", name: "site", branch: "main" },
  content: { directory: "content" },
  site: {
    origin: "https://example.com",
    previewPath: "/preview",
    versionPath: "/version.json",
  },
  allowedUserIds: [1234567],
  fields: [
    { name: "title", type: "string", required: true },
    { name: "description", type: "text" },
    { name: "date", type: "date", required: true },
    { name: "tags", type: "list" },
    { name: "draft", type: "boolean" },
  ],
});
```

Then install, deploy and set the secret.

```sh
npm install
npx cf deploy
npx cf workers secrets update GITHUB_CLIENT_SECRET --worker example-studio --type secret_text --text "<the client secret>"
```

The D1 database is created by the deploy, and the Studio creates its tables the first time it is used. The screen is part of the Worker, so there are no static files to configure. You can also set the secret in the Cloudflare dashboard, under the Worker's Settings, Variables and Secrets.

Open the Studio's address and sign in with GitHub.

To try it locally, put `GITHUB_CLIENT_SECRET="…"` in a file named `.dev.vars` next to `cloudflare.config.ts`, add `http://localhost:5173/auth/callback` as a second callback URL of the GitHub App, and run `npx cf dev`.

## Config

Everything is passed to `createStudio`. A wrong config stops the Worker at start with a message that names the wrong key.

| Key                                                        | Meaning                                                                          | Default                                              |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `title`                                                    | Name shown in the Studio                                                         | `"Studio"`                                           |
| `repository.owner`, `repository.name`, `repository.branch` | Where posts are read and committed                                               | required                                             |
| `content.directory`                                        | Folder that holds the posts                                                      | required                                             |
| `content.exclude`                                          | Folders inside it that are not posts, such as `["docs"]`                         | `[]`                                                 |
| `content.newPostPath`                                      | Where a new post goes; `{slug}` is the name the writer types                     | `"{slug}/index.md"`                                  |
| `site.origin`                                              | Origin of the site                                                               | required                                             |
| `site.previewPath`                                         | Path of the preview page; without it there is no preview                         | none                                                 |
| `site.versionPath`                                         | Path of the version file; without it there is no live check                      | none                                                 |
| `allowedUserIds`                                           | GitHub user ids that may sign in                                                 | required                                             |
| `fields`                                                   | Frontmatter fields shown as inputs                                               | `title` (required), `description`, `date` (required) |
| `linkCard`                                                 | Text inserted when an address is pasted on an empty line; `{url}` is the address | none                                                 |
| `image.maxWidth`                                           | Widest an added image may be, in pixels                                          | `1280`                                               |
| `commitMessage.create`, `commitMessage.update`             | Commit messages; `{slug}` is the post's name                                     | `"Add {slug}"`, `"Update {slug}"`                    |
| `github.url`, `github.apiUrl`, `github.graphqlUrl`         | For GitHub Enterprise Server                                                     | github.com                                           |

A field has a `name` (the frontmatter key), a `type` and optionally `label` and `required`.

| Type      | Input                | Accepted value                      |
| --------- | -------------------- | ----------------------------------- |
| `string`  | One line             | Text                                |
| `text`    | Several lines        | Text                                |
| `date`    | Date picker          | A real date written as `YYYY-MM-DD` |
| `boolean` | Checkbox             | `true` or `false`                   |
| `list`    | Comma-separated line | A list of text                      |

Frontmatter keys that are not listed are kept as they are and can be edited under "Frontmatter as text".

## How your content is treated

- The Markdown file is the only source of truth. Opening a post and saving it without a change does not alter one character, and editing one field replaces only that key's characters; comments, quoting, key order and line endings stay
- A draft lives in D1 until it is published or discarded, never on a branch
- Publishing uses GitHub's `createCommitOnBranch` with the head commit the Studio just read. If the branch moved but the post did not, the commit goes on the new head. If the post itself changed, nothing is written until the writer has chosen
- Images are committed in the post's folder, in the same commit as the post

## Security

- Sign-in is the GitHub App web flow with PKCE. The app needs only the Contents permission on the one repository
- The GitHub token never reaches the browser. The browser holds a random value in an `HttpOnly` cookie; D1 holds its hash and the tokens encrypted with a key derived from it. Neither side alone can use a token
- Only the user ids in `allowedUserIds` get a session, and removing an id ends that writer's sessions
- The Studio answers requests that change something only from its own origin, frames only `site.origin`, and cannot be framed itself
- The preview protocol checks the origin, the window and a version number on both sides

## Limits

- One Studio serves one content folder of one repository
- Cloudflare Workers with D1 is the only supported host
- Posts are not renamed or deleted from the Studio
- Two writers editing the same post each have their own draft; the second one to publish is asked to choose

## Development

```sh
vp install
vp run build
vp run lint
vp run typecheck
vp run test
vp run check:pack
vp run e2e
```

`vp run e2e` starts the example site, a local Studio Worker and a stand-in for GitHub, and drives the Studio in Chromium (run `npx playwright install chromium` once). `e2e/github-smoke.ts` runs the same reads and commits against the real GitHub API on a scratch branch.

### Releasing

Pushing a tag `v<version>` that matches `package.json` runs `.github/workflows/publish.yml`. One job builds, checks and packs the tarball; a second job, the only one allowed to ask GitHub for an OIDC token, publishes that tarball with `npm publish`. npm accepts it because this repository and that workflow file are set as the package's trusted publisher (`npm trust github ox-studio --repository naitokosuke/ox-studio --file publish.yml --allow-publish`). There is no npm token anywhere, and npm attaches a provenance statement that links each version to the commit and workflow run that built it.

## License

MIT
