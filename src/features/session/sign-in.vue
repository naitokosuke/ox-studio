<script setup lang="ts">
const { title, reason } = defineProps<{ title: string; reason: string | undefined }>();
</script>

<template>
  <main class="sign-in">
    <h1>{{ title }}</h1>
    <p v-if="reason !== undefined" class="reason" role="alert">{{ reason }}</p>
    <a class="button primary" href="/auth/login">Sign in with GitHub</a>
  </main>
</template>

<style scoped>
.sign-in {
  display: grid;
  gap: 1.25rem;
  justify-items: start;
  max-width: 24rem;
  margin: 0 auto;
  padding: 20dvh 1.25rem 2rem;
}

h1 {
  font-size: 1.5rem;
}

.reason {
  color: var(--studio-danger);
}
</style>
