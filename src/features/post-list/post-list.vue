<script setup lang="ts">
import { computed, onMounted, ref, useId } from "vue";
import { api } from "../../app/api.ts";
import { hrefOf, navigate } from "../../app/router.ts";
import { isSlug, newPostPath } from "../../config.ts";
import type { PublicConfig, StudioConfig } from "../../config.ts";
import type { PostList, PostSummary } from "./routes.ts";

const { config } = defineProps<{ config: PublicConfig }>();

const posts = ref<PostSummary[]>();
const failure = ref<string>();
const slug = ref("");
const slugId = useId();
const problemId = useId();

const slugProblem = computed(() => {
  if (slug.value === "") return undefined;
  if (!isSlug(slug.value)) return "Use lowercase letters, digits and hyphens.";
  const taken = posts.value?.some((post) => post.slug === slug.value) ?? false;
  return taken ? "A post with this name already exists." : undefined;
});

const load = async (): Promise<void> => {
  failure.value = undefined;
  try {
    posts.value = (await api<PostList>("/api/posts")).posts;
  } catch (error) {
    failure.value = error instanceof Error ? error.message : String(error);
  }
};

const create = (): void => {
  if (slug.value === "" || slugProblem.value !== undefined) return;
  navigate({ name: "edit", path: newPostPath(config as StudioConfig, slug.value) });
};

onMounted(load);
</script>

<template>
  <main class="list">
    <form class="new" @submit.prevent="create">
      <label :for="slugId">New post</label>
      <div class="new-row">
        <input
          :id="slugId"
          v-model.trim="slug"
          autocapitalize="off"
          autocomplete="off"
          placeholder="name-of-the-post"
          spellcheck="false"
          type="text"
          :aria-invalid="slugProblem !== undefined"
          :aria-describedby="problemId"
        />
        <button type="submit" class="primary" :disabled="slug === '' || slugProblem !== undefined">
          Create
        </button>
      </div>
      <p :id="problemId" class="problem" role="alert">{{ slugProblem }}</p>
    </form>

    <p v-if="failure !== undefined" class="problem" role="alert">
      {{ failure }} <button type="button" @click="load">Try again</button>
    </p>
    <p v-else-if="posts === undefined">Loading posts…</p>
    <p v-else-if="posts.length === 0">There are no posts yet. Create the first one above.</p>
    <ul v-else class="posts">
      <li v-for="post in posts" :key="post.path">
        <a :href="hrefOf({ name: 'edit', path: post.path })">
          <span class="post-title">{{ post.title === "" ? post.slug : post.title }}</span>
          <span class="post-meta">
            <span>{{ post.date === "" ? "no date" : post.date }}</span>
            <span>{{ post.slug }}</span>
            <span v-if="post.draft" class="badge">draft</span>
            <span v-if="!post.published" class="badge">not published</span>
            <span v-else-if="post.edited" class="badge">edited</span>
          </span>
        </a>
      </li>
    </ul>
  </main>
</template>

<style scoped>
.list {
  display: grid;
  gap: 1.25rem;
  max-width: 44rem;
  margin: 0 auto;
  padding: 1.25rem 1rem 4rem;
}

.new {
  display: grid;
  gap: 0.375rem;

  label {
    font-weight: 600;
  }
}

.new-row {
  display: flex;
  gap: 0.5rem;

  input {
    flex: 1;
    min-width: 0;
  }
}

.problem {
  min-height: 1.6em;
  color: var(--studio-danger);
}

.posts {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--studio-line);
  border-radius: 0.5rem;
  background: var(--studio-surface);

  li + li {
    border-top: 1px solid var(--studio-line);
  }

  a {
    display: grid;
    gap: 0.125rem;
    padding: 0.75rem 1rem;
    color: inherit;
    text-decoration: none;

    &:hover {
      background: color-mix(in oklch, var(--studio-accent) 8%, transparent);
    }
  }
}

.post-title {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.post-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  color: var(--studio-muted);
  font-size: 0.875rem;
}

.badge {
  padding: 0 0.5rem;
  border: 1px solid currentcolor;
  border-radius: 1rem;
}
</style>
