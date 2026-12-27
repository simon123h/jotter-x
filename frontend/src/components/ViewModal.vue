<script setup lang="ts">
import { ref } from "vue";
import { X } from "@lucide/vue";
import type { GroupField, ViewDef, ViewLayout } from "../utils/viewDsl";
import { t } from "../stores/i18n";

const props = defineProps<{
  view?: ViewDef | null;
}>();

const emit = defineEmits<{
  close: [];
  save: [payload: Omit<ViewDef, "id"> & { id?: string }];
  delete: [id: string];
}>();

const name = ref(props.view?.name ?? "");
const layout = ref<ViewLayout>(props.view?.layout ?? "list");
const gridCols = ref<number>(props.view?.gridCols ?? 0);
const group = ref<GroupField>(props.view?.group ?? "status");
const filter = ref(props.view?.filter ?? "");
const sort = ref(props.view?.sort ?? "position asc");
const limit = ref<number>(props.view?.limit ?? 0);
const columnsText = ref(props.view?.columns?.join(", ") ?? "");

const GROUP_OPTIONS: { value: GroupField; label: string }[] = [
  { value: "status", label: "Status" },
  { value: "priority", label: "Priority" },
  { value: "tags", label: "Tags" },
  { value: "dateBucket", label: "Date bucket" },
  { value: "project", label: "Project" },
  { value: "eisenhower", label: "Eisenhower" },
  { value: "none", label: "None (flat)" },
];

function submit() {
  if (!name.value.trim()) return;
  const parsedColumns = columnsText.value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  emit("save", {
    id: props.view?.id,
    name: name.value.trim(),
    layout: layout.value,
    gridCols: layout.value === "columns" && gridCols.value > 0 ? gridCols.value : undefined,
    columns: parsedColumns.length > 0 ? parsedColumns : undefined,
    group: group.value,
    filter: filter.value.trim() || undefined,
    sort: sort.value.trim() || undefined,
    limit: limit.value > 0 ? limit.value : undefined,
  });
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card" @keydown.esc="emit('close')">
      <header class="modal-header">
        <h3>{{ view?.id ? "Edit View" : "New View" }}</h3>
        <button type="button" class="icon-btn" @click="emit('close')">
          <X :size="18" />
        </button>
      </header>

      <form class="modal-body" @submit.prevent="submit">
        <label class="field">
          <span>{{ t.viewName }}</span>
          <input v-model="name" type="text" required placeholder="e.g. High Priority Work" autofocus />
        </label>

        <div class="field-row">
          <label class="field">
            <span>{{ t.viewLayout }}</span>
            <select v-model="layout">
              <option value="list">{{ t.viewLayoutList }}</option>
              <option value="columns">{{ t.viewLayoutColumns }}</option>
            </select>
          </label>
          <label class="field">
            <span>{{ t.viewGroupBy }}</span>
            <select v-model="group">
              <option v-for="opt in GROUP_OPTIONS" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </label>
        </div>

        <label class="field">
          <span>{{ t.viewFilterDsl }}</span>
          <input v-model="filter" type="text" placeholder="project == $active and status != archive" />
        </label>

        <label v-if="group !== 'none'" class="field">
          <span>{{ t.viewPinnedColumns }}</span>
          <input v-model="columnsText" type="text" placeholder="triage, in-progress, review, blocked" />
        </label>

        <div class="field-row">
          <label class="field">
            <span>{{ t.viewSort }}</span>
            <input v-model="sort" type="text" placeholder="due asc, priority desc" />
          </label>
          <label v-if="layout === 'columns'" class="field narrow">
            <span>{{ t.viewGridCols }}</span>
            <input v-model.number="gridCols" type="number" min="0" max="6" />
          </label>
          <label class="field narrow">
            <span>{{ t.viewLimit }}</span>
            <input v-model.number="limit" type="number" min="0" />
          </label>
        </div>

        <footer class="modal-footer">
          <button
            v-if="view?.id"
            type="button"
            class="btn danger"
            @click="emit('delete', view.id)"
          >
            Delete
          </button>
          <div class="spacer" />
          <button type="button" class="btn secondary" @click="emit('close')">{{ t.cancel }}</button>
          <button type="submit" class="btn primary">{{ view?.id ? "Save" : "Create" }}</button>
        </footer>
      </form>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 60;
}
.modal-card {
  width: min(520px, 94vw);
  background: var(--theme-bg-card);
  color: var(--theme-text-main);
  border: 1px solid var(--theme-border);
  border-radius: 10px;
  padding: 1rem 1.25rem;
}
.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.75rem;
}
.modal-header h3 {
  margin: 0;
  font-size: 1rem;
}
.icon-btn {
  background: transparent;
  border: none;
  color: var(--theme-text-muted);
  cursor: pointer;
  display: inline-flex;
  padding: 0.2rem;
}
.modal-body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.field-row {
  display: flex;
  gap: 0.65rem;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  flex: 1;
  font-size: 0.8rem;
  color: var(--theme-text-muted);
}
.field.narrow {
  flex: 0 0 88px;
}
.field input,
.field select {
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-base);
  color: var(--theme-text-input);
  border-radius: 6px;
  font-size: 0.85rem;
}
.modal-footer {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.35rem;
}
.spacer {
  flex: 1;
}
.btn {
  padding: 0.45rem 0.9rem;
  border-radius: 6px;
  border: 1px solid var(--theme-border);
  font-size: 0.85rem;
  cursor: pointer;
}
.btn.primary {
  background: var(--theme-primary);
  border-color: var(--theme-primary);
  color: #fff;
}
.btn.secondary {
  background: var(--theme-bg-column);
  color: var(--theme-text-main);
}
.btn.danger {
  background: transparent;
  border-color: #ef4444;
  color: #ef4444;
}
</style>
