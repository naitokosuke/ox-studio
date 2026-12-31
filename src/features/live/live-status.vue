<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { api } from "../../app/api.ts";
import type { LiveResult } from "./routes.ts";

const { commit, siteOrigin } = defineProps<{ commit: string; siteOrigin: string }>();

const result = ref<LiveResult>({ status: "waiting" });
const gaveUp = ref(false);
const pause = 5000;
const rounds = 120;
let stopped = false;

const wait = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, pause);
  });

const watch = async (): Promise<void> => {
  for (let round = 0; round < rounds && !stopped; round += 1) {
    const next = await api<LiveResult>(`/api/live?commit=${commit}`).catch((): LiveResult => ({
      status: "waiting",
    }));
    if (stopped) return;
    result.value = next;
    if (next.status !== "waiting") return;
    await wait();
  }
  gaveUp.value = !stopped;
};

onMounted(watch);
onBeforeUnmount(() => {
  stopped = true;
});
</script>

<template>
  <span v-if="result.status === 'live'" class="live">
    · Live on <a :href="siteOrigin" rel="noreferrer" target="_blank">the site</a>
  </span>
  <span v-else-if="result.status === 'unknown'" class="muted">
    · Cannot tell whether it is live: {{ result.reason }}
  </span>
  <span v-else-if="gaveUp" class="muted"
  >· Not live after ten minutes. Check the site's deploy.</span>
  <span v-else class="muted">· Waiting for the site to deploy…</span>
</template>

<style scoped>
.muted {
  color: var(--studio-muted);
}
</style>
