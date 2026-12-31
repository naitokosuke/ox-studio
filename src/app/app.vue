<script setup lang="ts">
import { onMounted } from "vue";
import PostEditor from "../features/editor/post-editor.vue";
import PostList from "../features/post-list/post-list.vue";
import SignIn from "../features/session/sign-in.vue";
import { route } from "./router.ts";
import { useSession } from "../features/session/use-session.ts";

const { state, load, signOut } = useSession();
onMounted(load);
</script>

<template>
  <p v-if="state.status === 'loading'" class="notice">Loading…</p>
  <p v-else-if="state.status === 'unreachable'" class="notice" role="alert">
    The Studio cannot be reached. Check the connection and reload.
  </p>
  <SignIn v-else-if="state.status === 'signed-out'" :title="state.title" :reason="state.reason" />
  <template v-else>
    <header class="bar">
      <a class="title" href="/">{{
        state.info.config.title
      }}</a>
      <span class="who">{{ state.info.user.login }}</span>
      <button type="button" @click="signOut">Sign out</button>
    </header>
    <PostList v-if="route.name === 'list'" :config="state.info.config" />
    <PostEditor v-else :key="route.path" :config="state.info.config" :path="route.path" />
  </template>
</template>

<style scoped>
.notice {
  padding: 2rem 1.25rem;
}

.bar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid var(--studio-line);
  background: var(--studio-surface);
}

.title {
  margin-inline-end: auto;
  font-weight: 700;
  color: inherit;
  text-decoration: none;
}

.who {
  color: var(--studio-muted);
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
