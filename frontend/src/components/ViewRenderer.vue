<script setup lang="ts">
import { computed, ref } from "vue";
import { ChevronDown, ChevronRight } from "@lucide/vue";
import { useKeyboard } from "../composables/useKeyboard";
import { useVaultStore, type Project, type Task } from "../stores/vault";
import { dateIso } from "../utils/dates";
import { getDropMutation, groupTasks, hasDslClause, inferCreateDefaults, toggleDslClause, type ViewDef } from "../utils/viewDsl";
import BulkActionBar from "./BulkActionBar.vue";
import BulkColorModal from "./BulkColorModal.vue";
import BulkDateModal from "./BulkDateModal.vue";
import BulkPickModal from "./BulkPickModal.vue";
import BulkTagModal from "./BulkTagModal.vue";
import KanbanBoard from "./KanbanBoard.vue";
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
const createBucket = ref<string | undefined>(undefined);
const showBulkTags = ref(false);
const showBulkColor = ref(false);
const bulkPickMode = ref<"column" | "project" | "priority" | null>(null);
const bulkDateMode = ref<"due" | "plan" | null>(null);
const focusedTaskId = ref<string | null>(null);
const selectedIds = ref<Set<string>>(new Set());
const collapsed = ref<Set<string>>(new Set());
const dragged = ref<{ task: Task; fromGroup: string } | null>(null);

const isKanban = computed(() => props.view.id === "kanban");
const showDone = computed(() => !hasDslClause(props.filterText, "status != done"));
const showArchive = computed(() => !hasDslClause(props.filterText, "status != archive"));

function openCreateModal(bucket?: string) {
  createBucket.value = bucket;
  emit("update:isCreatingTask", true);
}

function visibleColumnBuckets(): string[] {
  return props.project.buckets.filter((b) => {
    const l = b.toLowerCase();
    if (l === "done" && !showDone.value) return false;
    if (l === "archive" && !showArchive.value) return false;
    return true;
  });
}

function withinDays(iso: string | null | undefined, days: number): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return !Number.isNaN(ms) && Date.now() - ms <= days * 86_400_000;
}

const kanbanFilteredTasks = computed(() => {
  const horizonMatch = props.filterText.match(/\(\s*planned\s*==\s*null\s+or\s+planned\s*<=\s*\+(\d+)d\s*\)/i);
  const horizonCutoff = horizonMatch ? dateIso(Number(horizonMatch[1])) : null;
  const base = store.tasks.filter((t) => {
    const s = t.status.toLowerCase();
    if (s === "done" && !showDone.value) return false;
    if (s === "archive" && !showArchive.value) return false;
    if (horizonCutoff && t.planned_date && /^\d{4}-\d{2}-\d{2}$/.test(t.planned_date) && t.planned_date > horizonCutoff) {
      return false;
    }
    return true;
  });
  const stripped = props.filterText
    .replace(/\(\s*planned\s*==\s*null\s+or\s+planned\s*<=\s*\+\d+d\s*\)/gi, "")
    .replace(/\bproject\s*==\s*\$active\b/gi, "")
    .replace(/\bstatus\s*!=\s*(done|archive)\b/gi, "")
    .replace(/\band\b/gi, " ")
    .trim()
    .toLowerCase();
  if (!stripped) return base;
  const tokens = stripped.split(/\s+/);
  return base.filter((t) =>
    tokens.every((tok) => {
      if (tok.startsWith("#")) return t.tags.some((tag) => tag.includes(tok.slice(1)));
      if (tok === "!important") return t.priority === "high" || t.priority === "urgent";
      const pMap: Record<string, string> = {
        "!p0": "none",
        "!p1": "low",
        "!p2": "medium",
        "!p3": "high",
        "!p4": "urgent",
      };
      if (tok in pMap) return t.priority === pMap[tok];
      if (tok.startsWith("!")) return t.priority === tok.slice(1);
      const recentMatch = tok.match(/^recent:(\d+)d$/);
      if (recentMatch) return withinDays(t.created_at, Number(recentMatch[1]));
      const reviewMatch = tok.match(/^review:(\d+)d$/);
      if (reviewMatch) return t.status === "done" && withinDays(t.updated_at, Number(reviewMatch[1]));
      if (tok === "due:today") return t.due_date === dateIso();
      const dueDaysMatch = tok.match(/^due:(\d+)d$/);
      if (dueDaysMatch) {
        const cutoff = dateIso(Math.max(1, Number(dueDaysMatch[1])) - 1);
        return !!t.due_date && t.status !== "done" && t.due_date <= cutoff;
      }
      if (tok === "due:overdue") {
        return !!t.due_date && t.status !== "done" && t.due_date < dateIso();
      }
      if (tok.startsWith("due:")) return t.due_date === tok.slice(4);
      if (tok === "plan:today") {
        return (
          !!t.planned_date &&
          t.status !== "done" &&
          /^\d{4}-\d{2}-\d{2}$/.test(t.planned_date) &&
          t.planned_date <= dateIso()
        );
      }
      if (tok === "plan:overdue") {
        return (
          !!t.planned_date &&
          t.status !== "done" &&
          /^\d{4}-\d{2}-\d{2}$/.test(t.planned_date) &&
          t.planned_date < dateIso()
        );
      }
      const planDaysMatch = tok.match(/^plan:(\d+)d$/);
      if (planDaysMatch) {
        const cutoff = dateIso(Math.max(1, Number(planDaysMatch[1])) - 1);
        return !!t.planned_date && t.status !== "done" && /^\d{4}-\d{2}-\d{2}$/.test(t.planned_date) && t.planned_date <= cutoff;
      }
      if (tok.startsWith("plan:")) return t.planned_date === tok.slice(5);
      return t.title.toLowerCase().includes(tok) || t.body.toLowerCase().includes(tok);
    })
  );
});

const activeTasks = computed(() => (isKanban.value ? kanbanFilteredTasks.value : props.tasks));
const groups = computed(() => groupTasks(props.tasks, props.view, props.project.buckets));
const totalTasks = computed(() => groups.value.reduce((sum, g) => sum + g.tasks.length, 0));
const isCollapsible = computed(() => props.view.layout === "list" && props.view.group !== "none");

const targetIds = computed(() => {
  if (selectedIds.value.size > 0) return [...selectedIds.value];
  return focusedTaskId.value ? [focusedTaskId.value] : [];
});

const allProjectTags = computed(() => {
  const set = new Set<string>();
  for (const t of activeTasks.value) {
    for (const tag of t.tags) set.add(tag);
  }
  return [...set].sort();
});

const selectedTasksList = computed(() => activeTasks.value.filter((t) => targetIds.value.includes(t.id)));

const createDefaults = computed(() => (isKanban.value ? {} : inferCreateDefaults(props.view.filter, props.project.id)));

const createTargetProjectId = computed(() => {
  const pid = createDefaults.value.project_id;
  if (pid && store.projects.some((p) => p.id === pid)) return pid;
  return props.project.id;
});

const selectedTaskBuckets = computed(() => {
  const pid = selectedTask.value?.project_id ?? createTargetProjectId.value;
  return store.projects.find((p) => p.id === pid)?.buckets ?? props.project.buckets;
});

function findTaskById(id: string): Task | undefined {
  return activeTasks.value.find((t) => t.id === id) ?? store.tasks.find((t) => t.id === id);
}

function toggleGroup(key: string) {
  if (!isCollapsible.value) return;
  const next = new Set(collapsed.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  collapsed.value = next;
}

function confirmRecurringDone(tasks: Task[]): boolean {
  const recurring = tasks.filter((t) => t.recurrence && t.status !== "done");
  if (recurring.length === 0) return true;
  const label = recurring.length === 1 ? `"${recurring[0].title}" is a recurring task` : `${recurring.length} selected tasks are recurring`;
  return window.confirm(`${label}. my-tasks does not advance recurring tasks—marking done will stop it from repeating. Continue?`);
}

async function onDropGroup(targetGroup: string) {
  if (!dragged.value) return;
  const { task, fromGroup } = dragged.value;
  dragged.value = null;
  const patch = getDropMutation(props.view.group, fromGroup, targetGroup, task);
  if (!patch) return;
  if (patch.status === "done" && !confirmRecurringDone([task])) return;
  await store.updateTask(task.project_id, task.id, patch);
}

async function bulkUpdate(updates: Partial<Task>) {
  if (!targetIds.value.length) return;
  const affected = targetIds.value.map((id) => findTaskById(id)).filter((t): t is Task => !!t);
  if (updates.status === "done" && !confirmRecurringDone(affected)) return;
  selectedIds.value = new Set();
  await Promise.all(affected.map((t) => store.updateTask(t.project_id, t.id, updates)));
  if (updates.project_id && updates.project_id !== props.project.id && isKanban.value) {
    await store.selectProject(props.project.id, true);
  }
}

async function bulkAddTag(tag: string) {
  const affected = targetIds.value.map((id) => findTaskById(id)).filter((t): t is Task => !!t);
  await Promise.all(
    affected.map((t) => store.updateTask(t.project_id, t.id, { tags: [...new Set([...t.tags, tag])] }))
  );
}

async function bulkRemoveTag(tag: string) {
  const affected = targetIds.value.map((id) => findTaskById(id)).filter((t): t is Task => !!t);
  await Promise.all(
    affected.map((t) => store.updateTask(t.project_id, t.id, { tags: t.tags.filter((x) => x !== tag) }))
  );
}

async function bulkDelete() {
  if (!targetIds.value.length) return;
  const affected = targetIds.value.map((id) => findTaskById(id)).filter((t): t is Task => !!t);
  const label = affected.length === 1 ? "this task" : `${affected.length} selected tasks`;
  if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;
  selectedIds.value = new Set();
  await Promise.all(affected.map((t) => store.deleteTask(t.project_id, t.id)));
}

async function handleMoveTask(task: Task, targetBucket: string, position?: number) {
  if (targetBucket === "done" && !confirmRecurringDone([task])) return;
  await store.updateTask(task.project_id, task.id, position !== undefined ? { status: targetBucket, position } : { status: targetBucket });
}

async function handleMoveTasks(moves: Array<{ task: Task; position?: number }>, targetBucket: string) {
  if (targetBucket === "done" && !confirmRecurringDone(moves.map((m) => m.task))) return;
  await Promise.all(
    moves.map(({ task, position }) =>
      store.updateTask(task.project_id, task.id, position !== undefined ? { status: targetBucket, position } : { status: targetBucket })
    )
  );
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

async function handleSaveTask(updates: Partial<Task>) {
  if (props.isCreatingTask) {
    const targetProjectId = createTargetProjectId.value;
    const targetBuckets = store.projects.find((p) => p.id === targetProjectId)?.buckets ?? props.project.buckets;
    const bucket = updates.status || targetBuckets[0] || "todo";
    const maxPos = activeTasks.value
      .filter((t) => t.project_id === targetProjectId && t.status === bucket)
      .reduce((m, t) => Math.max(m, t.position), 0);
    await store.createTask(targetProjectId, {
      ...updates,
      position: maxPos + 1000,
    });
    emit("update:isCreatingTask", false);
    return;
  }
  if (!selectedTask.value) return;
  const { project_id, id } = selectedTask.value;
  const updated = await store.updateTask(project_id, id, updates);
  if (selectedTask.value?.id === id && selectedTask.value?.project_id === project_id) {
    selectedTask.value = updated;
  }
}

async function handleDeleteTask() {
  if (!selectedTask.value) return;
  if (!window.confirm(`Delete "${selectedTask.value.title}"? This cannot be undone.`)) return;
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
  if (!isKanban.value || token.includes("!=")) {
    emit("update:filterText", toggleDslClause(props.filterText, token));
    return;
  }
  const current = props.filterText.trim();
  const parts = current ? current.split(/\s+/) : [];
  if (parts.includes(token)) {
    emit("update:filterText", parts.filter((p) => p !== token).join(" "));
    return;
  }
  if (token.startsWith("review:") && !showDone.value) {
    emit("update:filterText", toggleDslClause(props.filterText, "status != done"));
  }
  emit("update:filterText", [...parts, token].join(" "));
}

useKeyboard({
  hasProject: () => true,
  isModalOpen: () =>
    !!(
      selectedTask.value ||
      props.isCreatingTask ||
      props.showShortcuts ||
      showBulkTags.value ||
      showBulkColor.value ||
      bulkPickMode.value ||
      bulkDateMode.value
    ),
  isBulkModalOpen: () => !!(showBulkTags.value || showBulkColor.value || bulkPickMode.value || bulkDateMode.value),
  columns: () =>
    isKanban.value
      ? visibleColumnBuckets().map((key) => ({
          key,
          tasks: kanbanFilteredTasks.value.filter((t) => t.status === key),
        }))
      : groups.value
          .filter((g) => !isCollapsible.value || !collapsed.value.has(g.key))
          .map((g) => ({ key: g.key, tasks: g.tasks })),
  isListLayout: () => !isKanban.value && props.view.layout === "list",
  filteredTasks: () => activeTasks.value,
  focusedTaskId,
  selectedIds,
  targetIds,
  onQuickAdd: () => openCreateModal(),
  onFocusSearch: () => emit("focus-search"),
  onToggleShortcuts: () => emit("update:showShortcuts", !props.showShortcuts),
  onCloseModals: () => {
    selectedTask.value = null;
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
  <KanbanBoard
    v-if="isKanban"
    :project="project"
    :tasks="kanbanFilteredTasks"
    :focused-task-id="focusedTaskId"
    :selected-ids="selectedIds"
    :show-done="showDone"
    :show-archive="showArchive"
    @move="handleMoveTask"
    @move-many="handleMoveTasks"
    @reorder-buckets="store.reorderBuckets(project.id, $event)"
    @add-bucket="store.addBucket(project.id, $event)"
    @rename-bucket="(from, to) => store.renameBucket(project.id, from, to)"
    @remove-bucket="store.removeBucket(project.id, $event)"
    @open="selectedTask = $event"
    @add-task="openCreateModal($event)"
    @toggle-done="handleToggleDone"
    @toggle-select="toggleSelectTask"
    @toggle-subtask="handleToggleSubtask"
    @select-many="(ids) => (selectedIds = new Set(ids))"
    @filter="toggleFilter"
  />
  <div v-else-if="totalTasks === 0" class="view-empty">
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
        <span class="view-group-count">{{ g.tasks.length }}</span>
      </header>
      <div v-if="!isCollapsible || !collapsed.has(g.key)" class="view-group-items">
        <div
          v-for="t in g.tasks"
          :key="`${g.key}:${t.project_id}:${t.id}`"
          draggable="true"
          @dragstart="dragged = { task: t, fromGroup: g.key }"
          @dragend="dragged = null"
        >
          <TaskCard
            :task="t"
            :is-focused="focusedTaskId === t.id"
            :is-selected="selectedIds.has(t.id)"
            @open="selectedTask = $event"
            @toggle-done="handleToggleDone"
            @toggle-select="toggleSelectTask"
            @toggle-subtask="handleToggleSubtask"
            @filter="toggleFilter"
          />
        </div>
      </div>
    </section>
  </div>

  <TaskModal
    v-if="selectedTask || isCreatingTask"
    :task="selectedTask"
    :buckets="selectedTaskBuckets"
    :default-bucket="createBucket"
    :defaults="isCreatingTask ? createDefaults : undefined"
    @close="
      selectedTask = null;
      emit('update:isCreatingTask', false);
      createBucket = undefined;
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
.view-renderer.layout-columns {
  display: flex;
  gap: 0;
  padding: 0;
  overflow-x: auto;
  height: 100%;
  align-items: stretch;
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
.view-group-count {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--theme-text-muted);
  background: var(--theme-bg-card);
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
}
.view-group-items {
  display: grid;
  gap: 0.35rem;
  padding: 8px 6px;
  overflow-y: auto;
  align-content: start;
}
</style>
