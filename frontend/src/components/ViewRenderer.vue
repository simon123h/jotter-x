<script setup lang="ts">
import { computed, ref } from "vue";
import { ChevronDown, ChevronRight, MoreVertical, Plus } from "@lucide/vue";
import { useKeyboard } from "../composables/useKeyboard";
import { t } from "../stores/i18n";
import { ConflictError, useVaultStore, type Project, type Task } from "../stores/vault";
import { dateIso } from "../utils/dates";
import { getDropMutation, groupTasks, hasDslClause, inferCreateDefaults, toggleDslClause, type ViewDef } from "../utils/viewDsl";
import BulkActionBar from "./BulkActionBar.vue";
import BulkColorModal from "./BulkColorModal.vue";
import BulkDateModal from "./BulkDateModal.vue";
import BulkPickModal from "./BulkPickModal.vue";
import BulkTagModal from "./BulkTagModal.vue";
import ColumnModal from "./ColumnModal.vue";
import ShortcutsModal from "./ShortcutsModal.vue";
import TaskCard from "./TaskCard.vue";
import TaskModal from "./TaskModal.vue";

const props = defineProps<{
  view: ViewDef;
  project: Project;
  tasks: Task[];
  filterText: string;
  isCreatingTask: boolean;
  showShortcuts: boolean;
}>();

const emit = defineEmits<{
  (e: "update:filterText", value: string): void;
  (e: "update:isCreatingTask", value: boolean): void;
  (e: "update:showShortcuts", value: boolean): void;
  (e: "focus-search"): void;
  (e: "close-app-modals"): void;
}>();

const store = useVaultStore();
const selectedTask = ref<Task | null>(null);
const createDefaultsOverride = ref<Partial<Task> | null>(null);
const createBucket = ref<string | undefined>(undefined);
const showBulkTags = ref(false);
const showBulkColor = ref(false);
const bulkPickMode = ref<"column" | "project" | "priority" | null>(null);
const bulkDateMode = ref<"due" | "plan" | null>(null);
const focusedTaskId = ref<string | null>(null);
const selectedIds = ref<Set<string>>(new Set());
const collapsed = ref<Set<string>>(new Set());
const dragged = ref<{ task: Task; fromGroup: string } | null>(null);
const dropTargetGroup = ref<string | null>(null);
const dropTargetTaskId = ref<string | null>(null);
const dropAfter = ref(false);
const menuBucket = ref<string | null>(null);
const newBucketName = ref("");
const gridVersion = ref(0);
const marquee = ref<{ startX: number; startY: number; curX: number; curY: number; additive: boolean; base: Set<string> } | null>(null);

const marqueeStyle = computed(() => {
  if (!marquee.value) return null;
  const { startX, startY, curX, curY } = marquee.value;
  const left = Math.min(startX, curX);
  const top = Math.min(startY, curY);
  const width = Math.abs(curX - startX);
  const height = Math.abs(curY - startY);
  if (width < 4 && height < 4) return null;
  return { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` };
});

function onBoardMouseDown(e: MouseEvent) {
  if (e.button !== 0) return;
  const el = e.target as HTMLElement | null;
  if (!el || el.closest("[data-task-id], button, input, select, textarea, a, .view-group-header, .board-end")) return;
  const additive = e.shiftKey || e.metaKey || e.ctrlKey;
  const base = additive ? new Set(selectedIds.value) : new Set<string>();
  marquee.value = { startX: e.clientX, startY: e.clientY, curX: e.clientX, curY: e.clientY, additive, base };

  const onMove = (ev: MouseEvent) => {
    if (!marquee.value) return;
    marquee.value = { ...marquee.value, curX: ev.clientX, curY: ev.clientY };
    const left = Math.min(marquee.value.startX, ev.clientX);
    const right = Math.max(marquee.value.startX, ev.clientX);
    const top = Math.min(marquee.value.startY, ev.clientY);
    const bottom = Math.max(marquee.value.startY, ev.clientY);
    if (right - left < 4 && bottom - top < 4) return;
    const next = new Set(marquee.value.base);
    document.querySelectorAll<HTMLElement>("[data-task-id]").forEach((card) => {
      const r = card.getBoundingClientRect();
      const overlaps = r.left < right && r.right > left && r.top < bottom && r.bottom > top;
      const id = card.dataset.taskId;
      if (overlaps && id) next.add(id);
    });
    selectedIds.value = next;
  };

  const onUp = () => {
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
    if (marquee.value) {
      const moved = Math.abs(marquee.value.curX - marquee.value.startX) >= 4 || Math.abs(marquee.value.curY - marquee.value.startY) >= 4;
      if (!moved && !marquee.value.additive && selectedIds.value.size > 0) {
        selectedIds.value = new Set();
      }
      marquee.value = null;
    }
  };

  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
}

const isStatusGrouped = computed(() => props.view.group === "status");
const showDone = computed(() => !hasDslClause(props.view.filter ?? "", "status != done"));
const showArchive = computed(() => !hasDslClause(props.view.filter ?? "", "status != archive"));

const visibleGroups = computed(() => {
  const raw = groupTasks(props.tasks, props.view, props.project.buckets);
  if (!isStatusGrouped.value) return raw;
  return raw.filter((g) => {
    const l = g.key.toLowerCase();
    if (l === "done" && !showDone.value) return false;
    if (l === "archive" && !showArchive.value) return false;
    return true;
  });
});

const totalTasks = computed(() => visibleGroups.value.reduce((sum, g) => sum + g.tasks.length, 0));
const isCollapsible = computed(() => props.view.layout === "list" && props.view.group !== "none");

const gridKeyPrefix = computed(() => (isStatusGrouped.value ? props.project.id : props.view.id));

function getGridCols(groupKey: string): number {
  void gridVersion.value;
  if (props.view.layout !== "columns" || (props.view.gridCols ?? 0) > 0) return 1;
  const raw = localStorage.getItem(`my-notes-col-grid:${gridKeyPrefix.value}:${groupKey}`);
  const n = Number(raw);
  return n === 2 || n === 3 ? n : 1;
}

function setGridCols(groupKey: string, cols: number) {
  localStorage.setItem(`my-notes-col-grid:${gridKeyPrefix.value}:${groupKey}`, String(cols));
  gridVersion.value++;
}

async function submitNewBucket() {
  const name = newBucketName.value.trim();
  if (!name) return;
  newBucketName.value = "";
  await store.addBucket(props.project.id, name);
}

function groupCreateDefaults(groupKey: string): Partial<Task> {
  if (props.view.group === "status") return { status: groupKey };
  if (props.view.group === "priority") return { priority: groupKey };
  if (props.view.group === "tags" && groupKey !== "untagged") return { tags: [groupKey] };
  if (props.view.group === "project") return { project_id: groupKey };
  if (props.view.group === "dateBucket") {
    if (groupKey === "Today") return { planned_date: dateIso() };
    if (groupKey === "This Week") return { planned_date: dateIso(1) };
  }
  return {};
}

function openCreateModal(groupKey?: string) {
  if (groupKey) {
    createBucket.value = props.view.group === "status" ? groupKey : undefined;
    createDefaultsOverride.value = groupCreateDefaults(groupKey);
  } else {
    createBucket.value = undefined;
    createDefaultsOverride.value = null;
  }
  emit("update:isCreatingTask", true);
}

const filterCreateDefaults = computed(() => inferCreateDefaults(props.view.filter, props.project.id));
const effectiveCreateDefaults = computed<Partial<Task>>(() => ({
  ...filterCreateDefaults.value,
  ...(createDefaultsOverride.value ?? {}),
}));

const createTargetProjectId = computed(() => {
  const pid = effectiveCreateDefaults.value.project_id;
  if (pid && store.projects.some((p) => p.id === pid)) return pid;
  return props.project.id;
});

const selectedTaskBuckets = computed(() => {
  const pid = selectedTask.value?.project_id ?? createTargetProjectId.value;
  return store.projects.find((p) => p.id === pid)?.buckets ?? props.project.buckets;
});

const targetIds = computed(() => {
  if (selectedIds.value.size > 0) return [...selectedIds.value];
  return focusedTaskId.value ? [focusedTaskId.value] : [];
});

const allProjectTags = computed(() => {
  const set = new Set<string>();
  for (const task of props.tasks) {
    for (const tag of task.tags) set.add(tag);
  }
  return [...set].sort();
});

const selectedTasksList = computed(() => props.tasks.filter((task) => targetIds.value.includes(task.id)));

function findTaskById(id: string): Task | undefined {
  return props.tasks.find((task) => task.id === id);
}

function toggleGroup(key: string) {
  if (!isCollapsible.value) return;
  const next = new Set(collapsed.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  collapsed.value = next;
}

function confirmRecurringDone(tasks: Task[]): boolean {
  const recurring = tasks.filter((task) => task.recurrence && task.status !== "done");
  if (recurring.length === 0) return true;
  const label = recurring.length === 1 ? `"${recurring[0].title}" is a recurring task` : `${recurring.length} selected tasks are recurring`;
  return window.confirm(`${label}${t.value.confirmRecurringSuffix}`);
}

function clearDrag() {
  dragged.value = null;
  dropTargetGroup.value = null;
  dropTargetTaskId.value = null;
  dropAfter.value = false;
}

function computeDropPosition(targetGroup: string, draggedTask: Task): number {
  const group = visibleGroups.value.find((g) => g.key === targetGroup);
  const siblings = (group?.tasks ?? []).filter(
    (t) => !(t.id === draggedTask.id && t.project_id === draggedTask.project_id),
  );
  if (siblings.length === 0) return 1000;
  if (!dropTargetTaskId.value) return siblings[siblings.length - 1].position + 1000;

  const idx = siblings.findIndex((t) => t.id === dropTargetTaskId.value);
  if (idx === -1) return siblings[siblings.length - 1].position + 1000;
  const insertAt = dropAfter.value ? idx + 1 : idx;
  if (insertAt <= 0) return siblings[0].position - 1000;
  if (insertAt >= siblings.length) return siblings[siblings.length - 1].position + 1000;
  return Math.round((siblings[insertAt - 1].position + siblings[insertAt].position) / 2);
}

async function onDropGroup(targetGroup: string) {
  if (!dragged.value) return;
  const { task, fromGroup } = dragged.value;
  const sameGroup = fromGroup === targetGroup;
  const groupPatch = getDropMutation(props.view.group, fromGroup, targetGroup, task);
  const hadCardTarget = !!dropTargetTaskId.value && dropTargetGroup.value === targetGroup;
  const position = hadCardTarget || !sameGroup ? computeDropPosition(targetGroup, task) : undefined;
  clearDrag();

  const patch: Partial<Task> = {};
  if (groupPatch) Object.assign(patch, groupPatch);
  if (position !== undefined && (hadCardTarget || (sameGroup && position !== task.position) || !sameGroup)) {
    patch.position = position;
  }
  if (Object.keys(patch).length === 0) return;
  if (patch.status === "done" && !confirmRecurringDone([task])) return;
  await store.updateTask(task.project_id, task.id, patch);
}

async function bulkUpdate(updates: Partial<Task>) {
  if (!targetIds.value.length) return;
  const affected = targetIds.value.map((id) => findTaskById(id)).filter((task): task is Task => !!task);
  if (updates.status === "done" && !confirmRecurringDone(affected)) return;
  selectedIds.value = new Set();
  await Promise.all(affected.map((task) => store.updateTask(task.project_id, task.id, updates)));
}

async function bulkAddTag(tag: string) {
  const affected = targetIds.value.map((id) => findTaskById(id)).filter((task): task is Task => !!task);
  await Promise.all(
    affected.map((task) => store.updateTask(task.project_id, task.id, { tags: [...new Set([...task.tags, tag])] }))
  );
}

async function bulkRemoveTag(tag: string) {
  const affected = targetIds.value.map((id) => findTaskById(id)).filter((task): task is Task => !!task);
  await Promise.all(
    affected.map((task) => store.updateTask(task.project_id, task.id, { tags: task.tags.filter((x) => x !== tag) }))
  );
}

async function bulkDelete() {
  if (!targetIds.value.length) return;
  const affected = targetIds.value.map((id) => findTaskById(id)).filter((task): task is Task => !!task);
  const label = affected.length === 1 ? "this task" : `${affected.length} selected tasks`;
  if (!window.confirm(`${t.value.confirmDeletePrefix} ${label}${t.value.confirmDeleteSuffix}`)) return;
  selectedIds.value = new Set();
  await Promise.all(affected.map((task) => store.deleteTask(task.project_id, task.id)));
}

async function handleToggleDone(task: Task) {
  const buckets = store.projects.find((p) => p.id === task.project_id)?.buckets ?? props.project.buckets;
  const target = task.status === "done" ? (buckets[0] ?? "todo") : "done";
  if (target === "done" && !confirmRecurringDone([task])) return;
  await store.updateTask(task.project_id, task.id, { status: target });
}

async function handleToggleSubtask(task: Task, lineIdx: number) {
  const lines = task.body.split("\n");
  const line = lines[lineIdx];
  if (!line) return;
  lines[lineIdx] = line.replace(/^(- )\[([ xX])\]/, (_m, prefix, state) => (state.toLowerCase() === "x" ? `${prefix}[ ]` : `${prefix}[x]`));
  await store.updateTask(task.project_id, task.id, { body: lines.join("\n") });
}

async function handleSaveTask(updates: Partial<Task> & { expected_body_hash?: string }) {
  if (props.isCreatingTask) {
    const targetProjectId = createTargetProjectId.value;
    const targetBuckets = store.projects.find((p) => p.id === targetProjectId)?.buckets ?? props.project.buckets;
    const bucket = updates.status || targetBuckets[0] || "todo";
    const maxPos = props.tasks
      .filter((task) => task.project_id === targetProjectId && task.status === bucket)
      .reduce((m, task) => Math.max(m, task.position), 0);
    await store.createTask(targetProjectId, {
      ...updates,
      position: maxPos + 1000,
    });
    createDefaultsOverride.value = null;
    createBucket.value = undefined;
    emit("update:isCreatingTask", false);
    return;
  }
  if (!selectedTask.value) return;
  const { project_id, id } = selectedTask.value;
  try {
    const updated = await store.updateTask(project_id, id, updates);
    if (selectedTask.value?.id === id && selectedTask.value?.project_id === project_id) {
      selectedTask.value = updated;
    }
  } catch (err) {
    if (err instanceof ConflictError) {
      window.alert(t.value.conflictWarning);
      await store.loadAllTasks();
    } else {
      throw err;
    }
  }
}

async function handleDeleteTask() {
  if (!selectedTask.value) return;
  if (!window.confirm(`${t.value.confirmDeletePrefix} "${selectedTask.value.title}"${t.value.confirmDeleteSuffix}`)) return;
  const { project_id, id } = selectedTask.value;
  await store.deleteTask(project_id, id);
  selectedTask.value = null;
}

function toggleSelectTask(task: Task) {
  const next = new Set(selectedIds.value);
  if (next.has(task.id)) next.delete(task.id);
  else next.add(task.id);
  selectedIds.value = next;
}

function toggleFilter(token: string) {
  emit("update:filterText", toggleDslClause(props.filterText, token));
}

useKeyboard({
  hasProject: () => true,
  isModalOpen: () =>
    !!(
      selectedTask.value ||
      props.isCreatingTask ||
      props.showShortcuts ||
      menuBucket.value ||
      showBulkTags.value ||
      showBulkColor.value ||
      bulkPickMode.value ||
      bulkDateMode.value
    ),
  isBulkModalOpen: () => !!(showBulkTags.value || showBulkColor.value || bulkPickMode.value || bulkDateMode.value),
  columns: () =>
    visibleGroups.value
      .filter((g) => !isCollapsible.value || !collapsed.value.has(g.key))
      .map((g) => ({ key: g.key, tasks: g.tasks })),
  isListLayout: () => props.view.layout === "list",
  filteredTasks: () => props.tasks,
  focusedTaskId,
  selectedIds,
  targetIds,
  onQuickAdd: () => openCreateModal(),
  onFocusSearch: () => emit("focus-search"),
  onToggleShortcuts: () => emit("update:showShortcuts", !props.showShortcuts),
  onCloseModals: () => {
    selectedTask.value = null;
    menuBucket.value = null;
    createDefaultsOverride.value = null;
    createBucket.value = undefined;
    emit("update:isCreatingTask", false);
    emit("update:showShortcuts", false);
    emit("close-app-modals");
    showBulkTags.value = false;
    showBulkColor.value = false;
    bulkPickMode.value = null;
    bulkDateMode.value = null;
  },
  onOpenTask: (task) => {
    selectedTask.value = task;
  },
  onToggleDone: handleToggleDone,
  onBulkUpdate: bulkUpdate,
  onOpenBulkTags: () => {
    showBulkTags.value = true;
  },
  onOpenBulkColor: () => {
    showBulkColor.value = true;
  },
  onOpenBulkPick: (mode) => {
    bulkPickMode.value = mode;
  },
  onOpenBulkDate: (mode) => {
    bulkDateMode.value = mode;
  },
});

defineExpose({ toggleFilter });
</script>

<template>
  <div v-if="totalTasks === 0 && !isStatusGrouped" class="view-empty">
    <p>{{ t.noMatchingTasks }}</p>
  </div>
  <div
    v-else
    class="view-renderer"
    :class="[`layout-${view.layout}`, { 'is-grid': (view.gridCols ?? 0) > 0 }]"
    :style="view.gridCols ? { gridTemplateColumns: `repeat(${view.gridCols}, minmax(0, 1fr))` } : undefined"
    @mousedown="onBoardMouseDown"
  >
    <section
      v-for="g in visibleGroups"
      :key="g.key"
      class="view-group"
      :class="`grid-${getGridCols(g.key)}`"
      @dragover.prevent="dropTargetGroup = g.key"
      @drop="onDropGroup(g.key)"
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
        <div class="view-group-actions" @click.stop>
          <span class="view-group-count">{{ g.tasks.length }}</span>
          <button
            v-if="view.group !== 'none' && view.group !== 'eisenhower'"
            type="button"
            class="col-action"
            :title="t.addTask"
            @click="openCreateModal(g.key)"
          >
            <Plus :size="14" />
          </button>
          <button
            v-if="isStatusGrouped"
            type="button"
            class="col-action"
            :title="t.columnOptions"
            @click="menuBucket = g.key"
          >
            <MoreVertical :size="14" />
          </button>
        </div>
      </header>
      <div
        v-if="!isCollapsible || !collapsed.has(g.key)"
        class="view-group-items"
        :style="getGridCols(g.key) > 1 ? { gridTemplateColumns: `repeat(${getGridCols(g.key)}, minmax(0, 1fr))` } : undefined"
      >
        <div
          v-for="task in g.tasks"
          :key="`${g.key}:${task.project_id}:${task.id}`"
          draggable="true"
          @dragstart="
            dragged = { task, fromGroup: g.key };
            dropTargetGroup = g.key;
            dropTargetTaskId = task.id;
            dropAfter = false;
          "
          @dragend="clearDrag"
        >
          <TaskCard
            :task="task"
            :is-dragging="dragged?.task.id === task.id && dragged?.task.project_id === task.project_id"
            :is-focused="focusedTaskId === task.id"
            :is-selected="selectedIds.has(task.id)"
            @dragover-card="
              (t, after) => {
                if (dragged) {
                  dropTargetGroup = g.key;
                  dropTargetTaskId = t.id;
                  dropAfter = after;
                }
              }
            "
            @open="selectedTask = $event"
            @toggle-done="handleToggleDone"
            @toggle-select="toggleSelectTask"
            @toggle-subtask="handleToggleSubtask"
            @filter="toggleFilter"
          />
        </div>
      </div>
    </section>

    <div v-if="isStatusGrouped && view.layout === 'columns'" class="board-end">
      <form class="add-column" @submit.prevent="submitNewBucket">
        <input v-model="newBucketName" type="text" :placeholder="t.addColumn" />
        <button type="submit" :title="t.addColumn">
          <Plus :size="15" />
        </button>
      </form>
    </div>
    <div v-if="marqueeStyle" class="marquee" :style="marqueeStyle" />
  </div>

  <ColumnModal
    v-if="menuBucket"
    :bucket="menuBucket"
    :can-delete="project.buckets.length > 1"
    :grid-cols="getGridCols(menuBucket)"
    @close="menuBucket = null"
    @rename="(next) => store.renameBucket(project.id, menuBucket!, next)"
    @set-grid="(cols) => setGridCols(menuBucket!, cols)"
    @delete="store.removeBucket(project.id, menuBucket!)"
  />

  <TaskModal
    v-if="selectedTask || isCreatingTask"
    :task="selectedTask"
    :buckets="selectedTaskBuckets"
    :default-bucket="createBucket"
    :defaults="isCreatingTask ? effectiveCreateDefaults : undefined"
    @close="
      selectedTask = null;
      createDefaultsOverride = null;
      createBucket = undefined;
      emit('update:isCreatingTask', false);
    "
    @save="handleSaveTask"
    @delete="handleDeleteTask"
  />

  <ShortcutsModal v-if="showShortcuts" @close="emit('update:showShortcuts', false)" />

  <BulkColorModal v-if="showBulkColor && targetIds.length > 0" @close="showBulkColor = false" @select="(color) => bulkUpdate({ color })" />

  <BulkTagModal
    v-if="showBulkTags && targetIds.length > 0"
    :selected-tasks="selectedTasksList"
    :all-tags="allProjectTags"
    @close="showBulkTags = false"
    @add-tag="bulkAddTag"
    @remove-tag="bulkRemoveTag"
  />

  <BulkPickModal
    v-if="bulkPickMode && targetIds.length > 0"
    :title="bulkPickMode === 'column' ? 'Move to Column' : bulkPickMode === 'project' ? 'Move to Project' : 'Set Priority'"
    :items="
      bulkPickMode === 'column'
        ? project.buckets.map((b) => ({ id: b, label: b }))
        : bulkPickMode === 'project'
          ? store.projects.filter((x) => x.id !== project.id).map((p) => ({ id: p.id, label: p.title }))
          : [
              { id: 'urgent', label: 'Urgent' },
              { id: 'high', label: 'High' },
              { id: 'medium', label: 'Medium' },
              { id: 'low', label: 'Low' },
              { id: 'none', label: 'None', shortcut: '0' },
            ]
    "
    @close="bulkPickMode = null"
    @select="
      (id) => bulkUpdate(bulkPickMode === 'column' ? { status: id } : bulkPickMode === 'project' ? { project_id: id } : { priority: id })
    "
  />

  <BulkDateModal
    v-if="bulkDateMode && targetIds.length > 0"
    :title="bulkDateMode === 'due' ? 'Set Due Date' : 'Set Planned Date'"
    @close="bulkDateMode = null"
    @select="(date) => bulkUpdate(bulkDateMode === 'due' ? { due_date: date } : { planned_date: date })"
  />

  <BulkActionBar
    v-if="selectedIds.size > 0"
    :count="selectedIds.size"
    @update="bulkUpdate"
    @open-column="bulkPickMode = 'column'"
    @open-project="bulkPickMode = 'project'"
    @open-priority="bulkPickMode = 'priority'"
    @open-due="bulkDateMode = 'due'"
    @open-plan="bulkDateMode = 'plan'"
    @open-color="showBulkColor = true"
    @open-tags="showBulkTags = true"
    @delete="bulkDelete"
    @clear="selectedIds = new Set()"
  />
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
.marquee {
  position: fixed;
  border: 1px solid var(--theme-primary);
  background: color-mix(in srgb, var(--theme-primary) 15%, transparent);
  pointer-events: none;
  z-index: 60;
}
.view-renderer.layout-columns {
  display: flex;
  gap: 0;
  padding: 0;
  overflow-x: auto;
  height: 100%;
  align-items: stretch;
  user-select: none;
}
.view-renderer.layout-columns.is-grid {
  display: grid;
  overflow-x: hidden;
  overflow-y: auto;
  align-items: stretch;
}
.view-renderer.layout-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 0;
  overflow-y: auto;
  height: 100%;
}
.view-group {
  background: var(--theme-bg-column);
  padding: 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.layout-columns .view-group {
  min-width: 280px;
  flex: 1;
  border-right: 1px solid var(--theme-border);
}
.layout-columns .view-group.grid-2 {
  min-width: 420px;
  flex: 1.5;
}
.layout-columns .view-group.grid-3 {
  min-width: 560px;
  flex: 2;
}
.layout-columns .view-group:last-child {
  border-right: none;
}
.layout-columns.is-grid .view-group {
  min-width: 0;
  border-right: 1px solid var(--theme-border);
  border-bottom: 1px solid var(--theme-border);
}
.layout-list .view-group {
  min-width: 0;
  flex: none;
  padding: 0.65rem 1rem;
  border-bottom: 1px solid var(--theme-border);
}
.layout-list .view-group:last-child {
  border-bottom: none;
}
.view-group-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.1rem 0.25rem;
}
.view-group-header.collapsible {
  cursor: pointer;
  user-select: none;
}
.view-group-title {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.9rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--theme-text-main);
}
.chevron {
  color: var(--theme-text-muted);
}
.view-group-actions {
  display: flex;
  align-items: center;
  gap: 0.3rem;
}
.view-group-count {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--theme-text-muted);
  background: var(--theme-bg-card);
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
}
.col-action {
  background: transparent;
  border: none;
  color: var(--theme-text-muted);
  cursor: pointer;
  padding: 0.15rem;
  display: inline-flex;
  border-radius: 4px;
}
.col-action:hover {
  background: var(--theme-bg-card);
  color: var(--theme-text-main);
}
.view-group-items {
  display: grid;
  gap: 0.35rem;
  padding: 8px 6px;
  overflow-y: auto;
  align-content: start;
}
.board-end {
  min-width: 200px;
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.add-column {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
}
.add-column input {
  flex: 1;
  min-width: 0;
  padding: 0.38rem 0.5rem;
  border: 1px solid var(--theme-border);
  border-radius: 6px;
  background: var(--theme-bg-card);
  color: var(--theme-text-input);
  font-size: 0.8rem;
}
.add-column button {
  padding: 0.38rem;
  border: 1px solid var(--theme-border);
  border-radius: 6px;
  background: var(--theme-bg-card);
  color: var(--theme-text-main);
  cursor: pointer;
  display: inline-flex;
}
</style>
