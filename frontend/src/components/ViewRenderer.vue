<script setup lang="ts">
import { computed, ref } from "vue";
import { ChevronDown, ChevronRight } from "lucide-vue-next";
import type { Task } from "../stores/vault";
import { evaluateView, getDropMutation, type ViewDef } from "../utils/viewDsl";
import TaskCard from "./TaskCard.vue";

const props = defineProps<{
  view: ViewDef;
  tasks: Task[];
  projectBuckets: string[];
  activeProjectId?: string | null;
}>();

const emit = defineEmits<{
  openTask: [task: Task];
  dropTask: [task: Task, patch: Partial<Task>];
}>();

const groups = computed(() => evaluateView(props.tasks, props.view, props.projectBuckets, props.activeProjectId));
const totalTasks = computed(() => groups.value.reduce((sum, g) => sum + g.tasks.length, 0));
const isCollapsible = computed(() => props.view.layout === "list" && props.view.group !== "none");
const collapsed = ref<Set<string>>(new Set());
const dragged = ref<{ task: Task; fromGroup: string } | null>(null);

function toggleGroup(key: string) {
  if (!isCollapsible.value) return;
  const next = new Set(collapsed.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  collapsed.value = next;
}

function onDrop(targetGroup: string) {
  if (!dragged.value) return;
  const { task, fromGroup } = dragged.value;
  dragged.value = null;
  const patch = getDropMutation(props.view.group, fromGroup, targetGroup, task);
  if (patch) emit("dropTask", task, patch);
}
</script>

<template>
  <div v-if="totalTasks === 0" class="view-empty">
    <p>No matching tasks</p>
  </div>
  <div
    v-else
    class="view-renderer"
    :class="[`layout-${view.layout}`, { 'is-grid': (view.cols ?? 0) > 0 }]"
    :style="view.cols ? { gridTemplateColumns: `repeat(${view.cols}, minmax(0, 1fr))` } : undefined"
  >
    <section
      v-for="g in groups"
      :key="g.key"
      class="view-group"
      @dragover.prevent
      @drop="onDrop(g.key)"
    >
      <header
        class="view-group-header"
        :class="{ collapsible: isCollapsible }"
        @click="toggleGroup(g.key)"
      >
        <span class="view-group-title">
          <template v-if="isCollapsible">
            <ChevronRight v-if="collapsed.has(g.key)" :size="14" class="chevron" />
            <ChevronDown v-else :size="14" class="chevron" />
          </template>
          {{ g.label }}
        </span>
        <span class="view-group-count">{{ g.tasks.length }}</span>
      </header>
      <div v-if="!isCollapsible || !collapsed.has(g.key)" class="view-group-items">
        <div
          v-for="t in g.tasks"
          :key="`${g.key}:${t.id}`"
          draggable="true"
          @dragstart="dragged = { task: t, fromGroup: g.key }"
          @dragend="dragged = null"
        >
          <TaskCard :task="t" @open="emit('openTask', t)" />
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.view-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--theme-text-muted);
  font-size: 14px;
}
.view-renderer.layout-columns {
  display: flex;
  gap: 14px;
  padding: 16px;
  overflow-x: auto;
  height: 100%;
  align-items: flex-start;
}
.view-renderer.layout-columns.is-grid {
  display: grid;
  overflow-x: hidden;
  overflow-y: auto;
}
.view-renderer.layout-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  overflow-y: auto;
  height: 100%;
}
.view-group {
  background: var(--theme-bg-column);
  border: 1px solid var(--theme-border);
  border-radius: 10px;
  padding: 10px;
  min-width: 260px;
  flex: 1 0 260px;
}
.layout-list .view-group {
  min-width: 0;
  flex: none;
}
.view-group-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
  font-weight: 600;
  font-size: 13px;
}
.view-group-header.collapsible {
  cursor: pointer;
  user-select: none;
}
.view-group-title {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.chevron {
  color: var(--theme-text-muted);
}
.view-group-count {
  color: var(--theme-text-muted);
  font-size: 12px;
}
.view-group-items {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
