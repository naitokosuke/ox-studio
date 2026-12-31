<script setup lang="ts">
import { computed, onMounted, ref, useId, useTemplateRef } from "vue";
import type { PublicConfig } from "../../config.ts";
import { slugOf } from "../../config.ts";
import type { StudioConfig } from "../../config.ts";
import { useImages } from "../image/use-images.ts";
import { checkPost, localImages } from "../post/check.ts";
import type { Problem } from "../post/check.ts";
import { bodyOf, fromTextarea, joinPost, setBody, splitPost } from "../post/frontmatter.ts";
import type { PreviewState } from "../preview/link.ts";
import PreviewPane from "../preview/preview-pane.vue";
import type { Commit } from "../github/commit.ts";
import PublishPanel from "../publish/publish-panel.vue";
import PostFields from "./post-fields.vue";
import { useEditor } from "./use-editor.ts";

const { config, path } = defineProps<{ config: PublicConfig; path: string }>();

const editor = useEditor(
  () => path,
  () => config.fields,
);
const { status, failure, text, save, changed, baseText } = editor;
const view = ref<"write" | "preview">("write");
const preview = ref<PreviewState>({ status: "waiting" });
const bodyId = useId();
const yamlId = useId();
const slug = computed(() => slugOf(config as StudioConfig, path));
const previewPath = computed(() => config.site.previewPath);

const yamlText = computed(() => (splitPost(text.value)?.yaml ?? "").replace(/\r?\n$/, ""));

const images = useImages(
  () => path,
  () => config.image.maxWidth,
);
const body = useTemplateRef<HTMLTextAreaElement>("body");
const adding = ref(false);

const localProblems = computed<Problem[]>(() =>
  checkPost({
    text: text.value,
    fields: config.fields,
    images: [...editor.images.value, ...images.drafted.value.map((image) => image.name)],
  }),
);

const addImages = async (files: File[]): Promise<void> => {
  const area = body.value;
  if (area === null || files.length === 0) return;
  adding.value = true;
  failure.value = "";
  try {
    for (const file of files) {
      const name = await images.add(file, editor.images.value);
      const start = area.selectionStart;
      area.setRangeText(`![](./${name})\n`, start, area.selectionEnd, "end");
      area.setSelectionRange(start + 2, start + 2);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    }
  } catch (error) {
    failure.value = error instanceof Error ? error.message : String(error);
  } finally {
    adding.value = false;
  }
};

const imagesIn = (list: FileList | undefined): File[] =>
  [...(list ?? [])].filter((file) => file.type.startsWith("image/"));

const onPick = async (event: Event): Promise<void> => {
  const input = event.target as HTMLInputElement;
  await addImages(imagesIn(input.files ?? undefined));
  input.value = "";
};

const onDrop = async (event: DragEvent): Promise<void> => {
  const files = imagesIn(event.dataTransfer?.files);
  if (files.length === 0) return;
  event.preventDefault();
  await addImages(files);
};

const open = async (): Promise<void> => {
  await editor.load();
  await images.load(editor.draftImageNames.value);
};
const siteProblems = computed<Problem[]>(() =>
  preview.value.checked?.text === text.value ? preview.value.checked.problems : [],
);
const problems = computed(() => [...localProblems.value, ...siteProblems.value]);
const loose = computed(() => problems.value.filter((problem) => problem.field === undefined));

const saveLabel = computed(() => {
  const labels = {
    clean: baseText.value === null ? "Not saved yet" : "No changes",
    pending: "Saving…",
    saving: "Saving…",
    saved: "Draft saved",
    local: "Kept in this browser. It will be saved when the Studio is reachable.",
  };
  return labels[save.value];
});

const onBody = (event: Event): void => {
  const { value } = event.target as HTMLTextAreaElement;
  editor.update(setBody(text.value, fromTextarea(value, text.value)));
};

const onYaml = (event: Event): void => {
  const value = fromTextarea((event.target as HTMLTextAreaElement).value, text.value);
  const parts = splitPost(text.value);
  const eol = text.value.includes("\r\n") ? "\r\n" : "\n";
  const yaml = value === "" ? "" : value + eol;
  editor.update(
    parts === undefined ? `---${eol}${yaml}---${eol}${text.value}` : joinPost({ ...parts, yaml }),
  );
};

const onPaste = (event: ClipboardEvent): void => {
  const files = imagesIn(event.clipboardData?.files);
  if (files.length > 0) {
    event.preventDefault();
    void addImages(files);
    return;
  }
  const template = config.linkCard;
  const pasted = event.clipboardData?.getData("text/plain").trim() ?? "";
  const area = event.target as HTMLTextAreaElement;
  if (template === undefined || !/^https?:\/\/\S+$/.test(pasted)) return;
  if (area.selectionStart !== area.selectionEnd) return;
  const before = area.value.slice(0, area.selectionStart);
  const after = area.value.slice(area.selectionEnd);
  const onEmptyLine = /(?:^|\n)$/.test(before) && /^(?:\n|$)/.test(after);
  if (!onEmptyLine) return;
  event.preventDefault();
  const card = template.replace("{url}", pasted);
  area.setRangeText(card, area.selectionStart, area.selectionEnd, "end");
  area.dispatchEvent(new Event("input", { bubbles: true }));
};

const discard = async (): Promise<void> => {
  if (!confirm("Throw away the draft and go back to the published text?")) return;
  await dropDraft();
};

const showWrite = (): void => {
  view.value = "write";
};

const showPreview = (): void => {
  view.value = "preview";
};

const blocked = computed(() => {
  if (localProblems.value.length > 0) return "Fix the problems before publishing.";
  if (previewPath.value === undefined) return undefined;
  if (preview.value.status === "mismatch") {
    return "The site speaks another version of the preview protocol.";
  }
  if (preview.value.checked?.text !== text.value) return "Waiting for the site to check the post…";
  return siteProblems.value.length > 0 ? "Fix the problems before publishing." : undefined;
});

const dropDraft = async (): Promise<void> => {
  await editor.discard();
  images.clear();
};

const onPublished = (commit: Commit): void => {
  const used = new Set(localImages(text.value));
  const added = images.drafted.value.map((image) => image.name).filter((name) => used.has(name));
  editor.images.value = [...editor.images.value, ...added];
  images.clear();
  editor.markPublished(commit.oid);
};

const onPreview = (state: PreviewState): void => {
  preview.value = state;
};

onMounted(open);
</script>

<template>
  <p v-if="status === 'loading'" class="notice">Opening {{ slug }}…</p>
  <p v-else-if="status === 'failed'" class="notice bad" role="alert">{{ failure }}</p>
  <main v-else class="editor" :data-view="view">
    <div class="toolbar">
      <a class="button" href="/">Posts</a>
      <p class="save" role="status" :data-save="save">{{ saveLabel }}</p>
      <button v-if="changed && baseText !== null" type="button" @click="discard">
        Discard draft
      </button>
      <PublishPanel
        :path
        :text
        :base-text="baseText"
        :branch="config.repository.branch"
        :blocked
        :flush="editor.flush"
        :site-origin="config.site.versionPath === undefined ? undefined : config.site.origin"
        @published="onPublished"
        @rebase="editor.rebase"
        @discard="dropDraft"
      />

    </div>

    <div v-if="previewPath !== undefined" aria-label="View" class="tabs" role="tablist">
      <button type="button" role="tab" :aria-selected="view === 'write'" @click="showWrite">
        Write
      </button>
      <button type="button" role="tab" :aria-selected="view === 'preview'" @click="showPreview">
        Preview
        <span v-if="problems.length > 0" class="count">{{ problems.length }}</span>
      </button>
    </div>

    <section aria-label="Write" class="write">
      <p v-if="failure !== ''" class="bad" role="alert">{{ failure }}</p>
      <PostFields :fields="config.fields" :text :problems="localProblems" @update="editor.update" />
      <details class="raw">
        <summary>Frontmatter as text</summary>
        <label class="visually-hidden" :for="yamlId">Frontmatter as text</label>
        <textarea
          :id="yamlId"
          autocapitalize="off"
          class="mono"
          rows="6"
          spellcheck="false"
          :value="yamlText"
          @input="onYaml"
        ></textarea>
      </details>
      <ul v-if="loose.length > 0" aria-label="Problems" class="problems">
        <li v-for="problem in loose" :key="problem.message">
          {{ problem.message }}
          <span v-if="problem.line !== undefined">(line {{ problem.line }})</span>
        </li>
      </ul>
      <div class="body-head">
        <label class="body-label" :for="bodyId">Body</label>
        <label class="button add-image">
          {{ adding ? "Adding…" : "Add image" }}
          <input
            accept="image/*"
            class="visually-hidden"
            multiple
            type="file"
            :disabled="adding"
            @change="onPick"
          />
        </label>
      </div>
      <textarea
        :id="bodyId"
        class="body"
        :value="bodyOf(text)"
        @input="onBody"
        ref="body"
        @paste="onPaste"
        @drop="onDrop"
      ></textarea>
    </section>

    <PreviewPane
      v-if="previewPath !== undefined"
      class="pane"
      :site-origin="config.site.origin"
      :preview-path="previewPath"
      :path
      :text
      :images="images.drafted.value"
      @change="onPreview"
    />
  </main>
</template>

<style scoped>
.notice {
  padding: 2rem 1.25rem;
}

.bad {
  color: var(--studio-danger);
}

.editor {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto 1fr;
  min-height: calc(100dvh - 3.75rem);
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid var(--studio-line);
}

.save {
  flex: 1;
  min-width: 8rem;
  font-size: 0.875rem;
  color: var(--studio-muted);

  &[data-save="local"] {
    color: var(--studio-danger);
  }
}

.tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-bottom: 1px solid var(--studio-line);

  button {
    border: 0;
    border-radius: 0;
    border-bottom: 3px solid transparent;
    background: none;

    &[aria-selected="true"] {
      border-bottom-color: var(--studio-accent);
      font-weight: 600;
    }
  }
}

.count {
  margin-inline-start: 0.375rem;
  padding: 0 0.5rem;
  border-radius: 1rem;
  background: var(--studio-danger);
  color: var(--studio-bg);
  font-size: 0.8125rem;
}

.write {
  display: grid;
  align-content: start;
  gap: 1rem;
  padding: 1rem;
  min-width: 0;
}

.editor {
  &[data-view="preview"] .write,
  &[data-view="write"] .pane {
    display: none;
  }
}

.raw {
  summary {
    min-height: 2.75rem;
    align-content: center;
    cursor: pointer;
    color: var(--studio-muted);
  }
}

.mono {
  font-family: var(--studio-mono);
  font-size: 0.875rem;
}

.problems {
  display: grid;
  gap: 0.25rem;
  margin: 0;
  padding: 0.75rem 1rem 0.75rem 2rem;
  border: 1px solid var(--studio-danger);
  border-radius: 0.5rem;
  color: var(--studio-danger);
}

.body-head {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 0.5rem;
  margin-block-end: -0.5rem;
}

.body-label {
  font-size: 0.875rem;
  font-weight: 600;
}

.add-image:focus-within {
  outline: 2px solid var(--studio-accent);
  outline-offset: 2px;
}

.body {
  min-height: 60dvh;
  field-sizing: content;
  line-height: 1.8;
  resize: vertical;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (min-width: 64rem) {
  .editor {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: auto 1fr;
    height: calc(100dvh - 3.75rem);
  }

  .toolbar {
    grid-column: 1 / -1;
  }

  .tabs {
    display: none;
  }

  .write {
    overflow-y: auto;
  }

  .editor[data-view] {
    .write {
      display: grid;
    }

    .pane {
      display: grid;
      border-inline-start: 1px solid var(--studio-line);
    }
  }
}
</style>
