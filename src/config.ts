import * as v from "valibot";

const origin = v.pipe(
  v.string(),
  v.check((value) => {
    try {
      return new URL(value).origin === value;
    } catch {
      return false;
    }
  }, "must be an origin such as https://example.com, without a path or a trailing slash"),
);

const relativePath = v.pipe(
  v.string(),
  v.regex(
    /^[^/\\][^\\]*[^/\\]$|^[^/\\]$/,
    "must be a relative path without a leading or trailing slash",
  ),
);

const field = v.object({
  name: v.pipe(v.string(), v.regex(/^[A-Za-z_][\w-]*$/, "must be a plain frontmatter key")),
  label: v.optional(v.string()),
  type: v.picklist(["string", "text", "date", "boolean", "list"]),
  required: v.optional(v.boolean(), false),
});

const schema = v.object({
  title: v.optional(v.string(), "Studio"),
  repository: v.object({
    owner: v.pipe(v.string(), v.minLength(1)),
    name: v.pipe(v.string(), v.minLength(1)),
    branch: v.pipe(v.string(), v.minLength(1)),
  }),
  content: v.object({
    directory: relativePath,
    exclude: v.optional(v.array(relativePath), []),
    newPostPath: v.optional(
      v.pipe(
        v.string(),
        v.regex(/^(?!\/).*\{slug\}.*\.md$/, "must contain {slug} and end with .md"),
      ),
      "{slug}/index.md",
    ),
  }),
  site: v.object({
    origin,
    previewPath: v.optional(v.pipe(v.string(), v.startsWith("/"))),
    versionPath: v.optional(v.pipe(v.string(), v.startsWith("/"))),
  }),
  allowedUserIds: v.pipe(
    v.array(v.pipe(v.number(), v.integer(), v.minValue(1))),
    v.minLength(1, "needs at least one GitHub user id"),
  ),
  fields: v.optional(v.array(field), [
    { name: "title", type: "string", required: true },
    { name: "description", type: "text" },
    { name: "date", type: "date", required: true },
  ]),
  linkCard: v.optional(v.pipe(v.string(), v.includes("{url}", "must contain {url}"))),
  image: v.optional(
    v.object({
      maxWidth: v.optional(v.pipe(v.number(), v.integer(), v.minValue(16)), 1280),
    }),
    {},
  ),
  commitMessage: v.optional(
    v.object({
      create: v.optional(v.pipe(v.string(), v.includes("{slug}")), "Add {slug}"),
      update: v.optional(v.pipe(v.string(), v.includes("{slug}")), "Update {slug}"),
    }),
    {},
  ),
  github: v.optional(
    v.object({
      url: v.optional(origin, "https://github.com"),
      apiUrl: v.optional(v.pipe(v.string(), v.url()), "https://api.github.com"),
      graphqlUrl: v.optional(v.pipe(v.string(), v.url()), "https://api.github.com/graphql"),
    }),
    {},
  ),
});

export type StudioConfigInput = v.InferInput<typeof schema>;
export type StudioConfig = v.InferOutput<typeof schema>;
export type Field = StudioConfig["fields"][number];

export const defineStudioConfig = (input: StudioConfigInput): StudioConfig => {
  const result = v.safeParse(schema, input);
  if (result.success) return result.output;
  const lines = result.issues.map(
    (issue) => `${v.getDotPath(issue) ?? "config"}: ${issue.message}`,
  );
  throw new Error(`ox-studio config is not valid\n${lines.join("\n")}`);
};

export const isPostPath = (config: StudioConfig, path: string): boolean => {
  const prefix = `${config.content.directory}/`;
  if (!path.startsWith(prefix) || !path.endsWith(".md")) return false;
  const inside = path.slice(prefix.length);
  return !config.content.exclude.some(
    (entry) => inside === entry || inside.startsWith(`${entry}/`),
  );
};

export const slugOf = (config: StudioConfig, path: string): string =>
  path
    .slice(config.content.directory.length + 1)
    .replace(/\/index\.md$/, "")
    .replace(/\.md$/, "");

export const newPostPath = (config: StudioConfig, slug: string): string =>
  `${config.content.directory}/${config.content.newPostPath.replace("{slug}", slug)}`;

export const isSlug = (slug: string): boolean => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);

export const publicConfig = (config: StudioConfig) => ({
  title: config.title,
  repository: config.repository,
  content: config.content,
  site: config.site,
  fields: config.fields,
  linkCard: config.linkCard,
  image: config.image,
});

export type PublicConfig = ReturnType<typeof publicConfig>;

export const isSafePostPath = (config: StudioConfig, path: string): boolean =>
  isPostPath(config, path) &&
  path.split("/").every((part) => part !== "" && part !== "." && part !== "..") &&
  !/[\u0000-\u001f\\]/.test(path);
