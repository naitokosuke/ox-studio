<script setup lang="ts">
import { computed, ref } from "vue";
import { api, ApiError } from "../../app/api.ts";
import type { Problem } from "../post/check.ts";
import type { Commit } from "../github/commit.ts";
import LiveStatus from "../live/live-status.vue";
import type { PublishResult } from "./routes.ts";

const { path, text, baseText, branch, blocked, flush, siteOrigin } = defineProps<{
  path: string;
  text: string;
  baseText: string | null;
  branch: string;
  blocked: string | undefined;
  flush: () => Promise<void>;
  siteOrigin: string | undefined;
}>();
const emit = defineEmits<{
  published: [commit: Commit];
  rebase: [headOid: string, theirs: string | null];
  discard: [];
}>();

type Conflict = Extract<PublishResult, { status: "conflict" }>;

const busy = ref(false);
const failure = ref<string>();
const refused = ref<Problem[]>([]);
const conflict = ref<Conflict>();
const done = ref<Commit>();
const changed = computed(() => text !== baseText);

const send = async (base: string | null): Promise<void> => {
  busy.value = true;
  failure.value = undefined;
  refused.value = [];
  try {
    await flush();
    const result = await api<PublishResult>(`/api/publish?path=${encodeURIComponent(path)}`, {
      method: "POST",
      json: { text, baseText: base },
    }).catch((error: unknown) => {
      const known = error instanceof ApiError && (error.status === 409 || error.status === 422);
      if (known) return error.body as unknown as PublishResult;
      throw error;
    });
    if (result.status === "published") {
      conflict.value = undefined;
      done.value = result.commit;
      emit("published", result.commit);
    } else if (result.status === "unchanged") {
      conflict.value = undefined;
      emit("published", { oid: result.headOid, url: "" });
    } else if (result.status === "conflict") {
      conflict.value = result;
    } else {
      refused.value = result.problems;
    }
  } catch (error) {
    failure.value = error instanceof Error ? error.message : String(error);
  } finally {
    busy.value = false;
  }
};

const publish = async (): Promise<void> => {
  done.value = undefined;
  await send(baseText);
};

const keepMine = async (): Promise<void> => {
  const current = conflict.value;
  if (current === undefined) return;
  emit("rebase", current.headOid, current.theirs);
  await send(current.theirs);
};

const takeTheirs = (): void => {
  conflict.value = undefined;
  emit("discard");
};
</script>

<template>
  <button
    type="button"
    class="primary"
    :disabled="busy || !changed || blocked !== undefined"
    :title="blocked"
    @click="publish"
  >
    {{ busy ? "Publishing…" : "Publish" }}
  </button>
  <p v-if="blocked !== undefined && changed" class="line muted">{{ blocked }}</p>
  <p v-if="failure !== undefined" class="line bad" role="alert">{{ failure }}</p>
  <ul v-if="refused.length > 0" class="line bad" role="alert">
    <li v-for="problem in refused" :key="problem.message">{{ problem.message }}</li>
  </ul>
  <p v-if="done !== undefined && !changed" class="line ok" role="status">
    Published to {{ branch }} as
    <a v-if="done.url !== ''" :href="done.url" rel="noreferrer" target="_blank">{{
      done.oid.slice(0, 7)
    }}</a>
    <LiveStatus v-if="siteOrigin !== undefined" :key="done.oid" :commit="done.oid" :site-origin />
  </p>
  <section v-if="conflict !== undefined" aria-label="Conflict" class="conflict" role="alertdialog">
    <h2>This post changed on {{ branch }} while you were writing</h2>
    <p>Nothing was saved. Compare both versions and choose which one to keep.</p>
    <div class="sides">
      <div>
        <h3>Published now</h3>
        <pre>{{ conflict.theirs ?? "(the post was removed)" }}</pre>
      </div>
      <div>
        <h3>Yours</h3>
        <pre>{{ text }}</pre>
      </div>
    </div>
    <div class="choices">
      <button type="button" :disabled="busy" @click="takeTheirs">
        Use the published one and drop mine
      </button>
      <button type="button" class="primary" :disabled="busy" @click="keepMine">
        Publish mine over it
      </button>
    </div>
  </section>
</template>

<style scoped>
.line {
  flex-basis: 100%;
  margin: 0;
  font-size: 0.875rem;
}

ul.line {
  padding-inline-start: 1.25rem;
}

.muted {
  color: var(--studio-muted);
}

.bad {
  color: var(--studio-danger);
}

.ok {
  color: var(--studio-ok);
}

.conflict {
  display: grid;
  gap: 0.75rem;
  flex-basis: 100%;
  padding: 1rem;
  border: 1px solid var(--studio-danger);
  border-radius: 0.5rem;
  background: var(--studio-surface);

  h2 {
    font-size: 1.0625rem;
  }

  h3 {
    margin: 0 0 0.25rem;
    font-size: 0.875rem;
  }

  pre {
    max-height: 40dvh;
    margin: 0;
    padding: 0.75rem;
    overflow: auto;
    border: 1px solid var(--studio-line);
    border-radius: 0.5rem;
    font-family: var(--studio-mono);
    font-size: 0.8125rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
}

.sides {
  display: grid;
  gap: 0.75rem;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
}

.choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}
</style>
