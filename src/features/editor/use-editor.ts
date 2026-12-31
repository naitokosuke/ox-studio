import { Temporal } from "temporal-polyfill-lite";
import { computed, onBeforeUnmount, ref } from "vue";
import { api, ApiError } from "../../app/api.ts";
import type { Field } from "../../config.ts";
import type { OpenedPost } from "../post-list/routes.ts";
import { newPostText } from "./template.ts";

export type SaveState = "clean" | "pending" | "saving" | "saved" | "local";

interface Backup {
  text: string;
  baseOid: string;
  baseText: string | null;
  at: number;
}

const delay = 800;

const backupKey = (path: string): string => `ox-studio:draft:${path}`;

const readBackup = (path: string): Backup | undefined => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(backupKey(path)) ?? "null");
    const backup = parsed as Partial<Backup> | null;
    const complete =
      backup !== null &&
      typeof backup.text === "string" &&
      typeof backup.baseOid === "string" &&
      typeof backup.at === "number" &&
      (typeof backup.baseText === "string" || backup.baseText === null);
    return complete ? (backup as Backup) : undefined;
  } catch {
    return undefined;
  }
};

export const useEditor = (readPath: () => string, readFields: () => Field[]) => {
  const path = readPath();
  const status = ref<"loading" | "ready" | "failed">("loading");
  const failure = ref("");
  const text = ref("");
  const baseOid = ref("");
  const baseText = ref<string | null>(null);
  const headOid = ref("");
  const repositoryText = ref<string | null>(null);
  const images = ref<string[]>([]);
  const draftImageNames = ref<string[]>([]);
  const save = ref<SaveState>("clean");
  const changed = computed(() => text.value !== baseText.value);
  const query = `path=${encodeURIComponent(path)}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let touched = false;

  const store = async (): Promise<void> => {
    timer = undefined;
    if (!touched) return;
    const sending = text.value;
    save.value = "saving";
    try {
      if (sending === baseText.value) {
        await api(`/api/draft?${query}`, { method: "DELETE" });
      } else {
        await api(`/api/draft?${query}`, {
          method: "PUT",
          json: { text: sending, baseOid: baseOid.value, baseText: baseText.value },
        });
      }
      if (text.value !== sending) return;
      localStorage.removeItem(backupKey(path));
      save.value = sending === baseText.value ? "clean" : "saved";
    } catch (error) {
      if (text.value !== sending) return;
      save.value = "local";
      if (error instanceof ApiError && error.status === 401)
        failure.value = "Sign in again to keep saving.";
    }
  };

  const schedule = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => void store(), delay);
  };

  const update = (next: string): void => {
    if (next === text.value) return;
    text.value = next;
    touched = true;
    save.value = "pending";
    const backup: Backup = {
      text: next,
      baseOid: baseOid.value,
      baseText: baseText.value,
      at: Temporal.Now.instant().epochMilliseconds,
    };
    try {
      localStorage.setItem(backupKey(path), JSON.stringify(backup));
    } catch {
      failure.value = "This browser cannot keep a copy while offline.";
    }
    schedule();
  };

  const adopt = (opened: OpenedPost): void => {
    headOid.value = opened.headOid;
    repositoryText.value = opened.text;
    images.value = opened.images;
    draftImageNames.value = opened.draftImages;
    const backup = readBackup(path);
    const newerBackup =
      backup !== undefined && (opened.draft === null || backup.at > opened.draft.updatedAt * 1000);
    const draft = newerBackup ? backup : opened.draft;
    if (draft !== null && draft !== undefined) {
      text.value = draft.text;
      baseOid.value = draft.baseOid;
      baseText.value = draft.baseText;
      save.value = newerBackup ? "pending" : "saved";
      touched = newerBackup;
      if (newerBackup) schedule();
      return;
    }
    baseOid.value = opened.headOid;
    baseText.value = opened.text;
    text.value = opened.text ?? newPostText(readFields());
    save.value = "clean";
    touched = false;
  };

  const load = async (): Promise<void> => {
    status.value = "loading";
    try {
      adopt(await api<OpenedPost>(`/api/post?${query}`));
      status.value = "ready";
    } catch (error) {
      failure.value = error instanceof Error ? error.message : String(error);
      status.value = "failed";
    }
  };

  const flush = async (): Promise<void> => {
    if (timer === undefined) return;
    clearTimeout(timer);
    await store();
  };

  const rebase = (oid: string, theirs: string | null): void => {
    headOid.value = oid;
    repositoryText.value = theirs;
    baseOid.value = oid;
    baseText.value = theirs;
    touched = true;
    save.value = "pending";
    schedule();
  };

  const markPublished = (oid: string): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    touched = false;
    headOid.value = oid;
    baseOid.value = oid;
    baseText.value = text.value;
    repositoryText.value = text.value;
    localStorage.removeItem(backupKey(path));
    save.value = "clean";
  };

  const discard = async (): Promise<void> => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    await api(`/api/draft?${query}`, { method: "DELETE" });
    localStorage.removeItem(backupKey(path));
    await load();
  };

  const retry = (): void => {
    if (save.value === "local") schedule();
  };
  addEventListener("online", retry);
  onBeforeUnmount(() => {
    removeEventListener("online", retry);
    if (timer !== undefined) {
      clearTimeout(timer);
      void store();
    }
  });

  return {
    status,
    failure,
    text,
    baseOid,
    baseText,
    headOid,
    repositoryText,
    images,
    draftImageNames,
    save,
    changed,
    load,
    update,
    discard,
    flush,
    rebase,
    markPublished,
  };
};
