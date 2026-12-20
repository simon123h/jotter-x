<script setup lang="ts">
import { computed, ref } from "vue";
import type { Task } from "../stores/vault";
import { evaluateView, getDropMutation, type ViewDef } from "../utils/viewDsl";
import TaskCard from "./TaskCard.vue";

const props = defineProps<{
  view: ViewDef;
  tasks: Task[];
  projectBuckets: string[];
}>();

const emit = defineEmits<{
  openTask: [task: Task];
  dropTask: [task: Task, patch: Partial<Task>];
}>();

const groups = computed(() => evaluateView(props.tasks, props.view, props.projectBuckets));
const dragged = ref<{ task: Task; fromGroup: string } | null>(null);

function onDrop(targetGroup: string) {
  if (!dragged.value) return;
  const { task, fromGroup } = dragged.value;
  dragged.value = null;
  const patch = getDropMutation(props.view.group, fromGroup, targetGroup, task);
  if (patch) emit("dropTask", task, patch);
}
</script>

<template>
  <div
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
      <header class="view-group-header">
        <span class="view-group-title">{{ g.label }}</span>
        <span class="view-group-count">{{ g.tasks.length }}</span>
      </header>
      <div class="view-group-items">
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
