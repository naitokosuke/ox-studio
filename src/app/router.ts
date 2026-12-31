import { ref } from "vue";

export type Route = { name: "list" } | { name: "edit"; path: string };

const parse = (url: URL | Location): Route => {
  const path = new URLSearchParams(url.search).get("path");
  return url.pathname === "/edit" && path !== null ? { name: "edit", path } : { name: "list" };
};

export const route = ref<Route>(parse(location));

export const hrefOf = (to: Route): string =>
  to.name === "edit" ? `/edit?path=${encodeURIComponent(to.path)}` : "/";

export const navigate = (to: Route): void => {
  history.pushState(null, "", hrefOf(to));
  route.value = to;
};

addEventListener("popstate", () => {
  route.value = parse(location);
});

addEventListener("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
  if (link === null || modified || event.defaultPrevented || link.target !== "") return;
  const url = new URL(link.href);
  if (url.origin !== location.origin || url.pathname.startsWith("/auth/")) return;
  event.preventDefault();
  navigate(parse(url));
});
