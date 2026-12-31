<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, toRaw, useTemplateRef, watch } from "vue";
import { createPreviewLink } from "./link.ts";
import type { PreviewLink, PreviewState } from "./link.ts";
import type { PreviewImage } from "./protocol.ts";

const { siteOrigin, previewPath, path, text, images } = defineProps<{
  siteOrigin: string;
  previewPath: string;
  path: string;
  text: string;
  images: PreviewImage[];
}>();
const emit = defineEmits<{ change: [state: PreviewState] }>();

const frame = useTemplateRef<HTMLIFrameElement>("frame");
const state = ref<PreviewState>({ status: "waiting" });
const slow = ref(false);
let link: PreviewLink | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let patience: ReturnType<typeof setTimeout> | undefined;

const send = (): void => {
  link?.send({ path, text, images: images.map((image) => ({ ...toRaw(image) })) });
};

onMounted(() => {
  link = createPreviewLink({
    host: window,
    frame: () => frame.value?.contentWindow ?? null,
    siteOrigin,
    onChange: (next) => {
      state.value = next;
      emit("change", next);
    },
  });
  send();
});

watch(
  () => [text, images],
  () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(send, 250);
  },
);

onBeforeUnmount(() => {
  link?.close();
  if (timer !== undefined) clearTimeout(timer);
});
</script>

<template>
  <section aria-label="Preview" class="preview">
    <p v-if="state.status === 'mismatch'" class="status bad" role="alert">
      The site speaks another version of the preview protocol. Update ox-studio on the site and in
      the Studio to the same version. Publishing is blocked until then.
    </p>
    <p v-else-if="state.status === 'waiting'" class="status">
      Waiting for the site…
      <span class="late bad">
        The preview page at {{ siteOrigin }}{{ previewPath }} has not answered. Check that it calls
        connectStudio with this Studio's origin.
      </span>
    </p>
    <iframe
      ref="frame"
      title="Preview"
      :src="siteOrigin + previewPath"
      referrerpolicy="no-referrer"
      sandbox="allow-scripts allow-same-origin"
    ></iframe>
  </section>
</template>

<style scoped>
.preview {
  display: grid;
  grid-template-rows: auto 1fr;
  min-height: 0;
  height: 100%;
}

iframe {
  grid-row: 2;
  width: 100%;
  height: 100%;
  min-height: 60dvh;
  border: 0;
  background: #fff;
}

.status {
  padding: 0.5rem 1rem;
  font-size: 0.875rem;
  color: var(--studio-muted);
}

.bad {
  color: var(--studio-danger);
}

.late {
  visibility: hidden;
  animation: appear 0s 8s forwards;
}

@keyframes appear {
  to {
    visibility: visible;
  }
}
</style>
