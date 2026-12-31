<script setup lang="ts">
import { computed, useId } from "vue";
import type { Field } from "../../config.ts";
import type { Problem } from "../post/check.ts";
import { readFrontmatter, setField } from "../post/frontmatter.ts";
import type { FieldValue } from "../post/frontmatter.ts";

const { fields, text, problems } = defineProps<{
  fields: Field[];
  text: string;
  problems: Problem[];
}>();
const emit = defineEmits<{ update: [text: string] }>();

const prefix = useId();
const frontmatter = computed(() => readFrontmatter(text));
const broken = computed(() => frontmatter.value.error !== undefined);

const shown = (field: Field): string => {
  const value = frontmatter.value.values[field.name];
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) return value.map(String).join(", ");
  return typeof value === "string" ? value : JSON.stringify(value);
};

const isPickableDate = (field: Field): boolean => /^(?:\d{4}-\d{2}-\d{2})?$/.test(shown(field));

const problemOf = (field: Field): string | undefined =>
  problems.find((problem) => problem.field === field.name)?.message;

const write = (field: Field, value: FieldValue): void => {
  emit("update", setField(text, field.name, value));
};

const onText = (field: Field, event: Event): void => {
  const { value } = event.target as HTMLInputElement | HTMLTextAreaElement;
  if (field.type === "list") {
    const items = value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== "");
    write(field, items);
    return;
  }
  write(field, value);
};

const onCheck = (field: Field, event: Event): void => {
  write(field, (event.target as HTMLInputElement).checked);
};
</script>

<template>
  <fieldset class="fields" :disabled="broken">
    <legend class="visually-hidden">Frontmatter</legend>
    <p v-if="broken" class="note" role="alert">
      The frontmatter cannot be read. Fix it in “Frontmatter as text” below.
    </p>
    <div v-for="field in fields" :key="field.name" class="field" :class="field.type">
      <template v-if="field.type === 'boolean'">
        <label class="check">
          <input
            type="checkbox"
            :checked="frontmatter.values[field.name] === true"
            @change="onCheck(field, $event)"
          />
          <span>{{ field.label ?? field.name }}</span>
        </label>
      </template>
      <template v-else>
        <label :for="`${prefix}-${field.name}`">
          {{ field.label ?? field.name }}
          <span v-if="field.required" class="required">required</span>
        </label>
        <textarea
          v-if="field.type === 'text'"
          :id="`${prefix}-${field.name}`"
          rows="2"
          :value="shown(field)"
          :aria-invalid="problemOf(field) !== undefined"
          @input="onText(field, $event)"
        ></textarea>
        <input
          v-else
          :id="`${prefix}-${field.name}`"
          :type="field.type === 'date' && isPickableDate(field) ? 'date' : 'text'"
          :value="shown(field)"
          :placeholder="field.type === 'list' ? 'one, two' : undefined"
          :aria-invalid="problemOf(field) !== undefined"
          @change="field.type === 'list' ? onText(field, $event) : undefined"
          @input="field.type === 'list' ? undefined : onText(field, $event)"
        />
      </template>
      <p v-if="problemOf(field) !== undefined" class="problem">{{ problemOf(field) }}</p>
    </div>
  </fieldset>
</template>

<style scoped>
.fields {
  display: grid;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.field {
  display: grid;
  gap: 0.25rem;

  label {
    font-size: 0.875rem;
    font-weight: 600;
  }
}

.check {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.75rem;

  input {
    width: 1.25rem;
    height: 1.25rem;
  }
}

.required {
  margin-inline-start: 0.375rem;
  font-weight: 400;
  color: var(--studio-muted);
}

.problem,
.note {
  font-size: 0.875rem;
  color: var(--studio-danger);
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
