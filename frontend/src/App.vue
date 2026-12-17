<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useEventListener } from '@vueuse/core'
import { useKeyboard } from './composables/useKeyboard'
import BulkActionBar from './components/BulkActionBar.vue'
import BulkColorModal from './components/BulkColorModal.vue'
import BulkDateModal from './components/BulkDateModal.vue'
import BulkPickModal from './components/BulkPickModal.vue'
import BulkTagModal from './components/BulkTagModal.vue'
import KanbanBoard from './components/KanbanBoard.vue'
import ProjectSidebar from './components/ProjectSidebar.vue'
import PromptModal from './components/PromptModal.vue'
import SettingsView from './components/SettingsView.vue'
import ShortcutsModal from './components/ShortcutsModal.vue'
import TaskModal from './components/TaskModal.vue'
import TopBar from './components/TopBar.vue'
import { useVaultStore, type Task } from './stores/vault'

const store = useVaultStore()
const route = useRoute()
const router = useRouter()
const filterText = ref('')
const selectedTask = ref<Task | null>(null)
const isCreatingTask = ref(false)
const createBucket = ref<string | undefined>(undefined)
const showSettings = ref(false)
const showShortcuts = ref(false)
const showBulkTags = ref(false)
const showBulkColor = ref(false)
const bulkPickMode = ref<'column' | 'project' | 'priority' | null>(null)
const bulkDateMode = ref<'due' | 'plan' | null>(null)
const sidebarOpen = ref(true)
const focusedTaskId = ref<string | null>(null)
const selectedIds = ref<Set<string>>(new Set())
const topBarRef = ref<InstanceType<typeof TopBar> | null>(null)
const projectPrompt = ref<{
  mode: 'create' | 'rename'
  projectId?: string
  initial?: string
} | null>(null)

onMounted(async () => {
  await router.isReady()
  const paramId = route.params.projectId as string | undefined
  await store.loadProjects(paramId)
  if (store.activeProjectId && store.activeProjectId !== paramId) {
    router.replace({ name: 'project', params: { projectId: store.activeProjectId } })
  }
})

useEventListener(window, 'focus', () => {
  if (
    store.activeProjectId &&
    !selectedTask.value &&
    !isCreatingTask.value &&
    !showSettings.value &&
    !showShortcuts.value &&
    !projectPrompt.value
  ) {
    store.selectProject(store.activeProjectId)
  }
})

watch(
  () => route.params.projectId,
  (id) => {
    if (typeof id === 'string' && id && id !== store.activeProjectId) {
      store.selectProject(id)
    }
  },
)

function openProject(projectId: string) {
  showSettings.value = false
  store.selectProject(projectId)
  router.push({ name: 'project', params: { projectId } })
}

function openCreateModal(bucket?: string) {
  createBucket.value = bucket
  isCreatingTask.value = true
}

function visibleColumnBuckets(): string[] {
  if (!activeProject.value) return []
  return activeProject.value.buckets.filter((b) => {
    const l = b.toLowerCase()
    if (l === 'done' && !store.showDone) return false
    if (l === 'archive' && !store.showArchive) return false
    return true
  })
}

const targetIds = computed(() => {
  if (selectedIds.value.size > 0) return [...selectedIds.value]
  return focusedTaskId.value ? [focusedTaskId.value] : []
})

const allProjectTags = computed(() => {
  const set = new Set<string>()
  for (const t of store.tasks) {
    for (const tag of t.tags) set.add(tag)
  }
  return [...set].sort()
})

const selectedTasksList = computed(() =>
  store.tasks.filter((t) => targetIds.value.includes(t.id)),
)

async function bulkUpdate(updates: Partial<Task>) {
  if (!activeProject.value || !targetIds.value.length) return
  const ids = [...targetIds.value]
  selectedIds.value = new Set()
  await Promise.all(ids.map((id) => store.updateTask(activeProject.value!.id, id, updates)))
  if (updates.project_id && updates.project_id !== activeProject.value.id) {
    store.tasks = store.tasks.filter((t) => !ids.includes(t.id))
  }
}

async function bulkAddTag(tag: string) {
  if (!activeProject.value || !targetIds.value.length) return
  const ids = [...targetIds.value]
  await Promise.all(
    ids.map((id) => {
      const t = store.tasks.find((x) => x.id === id)
      const tags = t ? [...new Set([...t.tags, tag])] : [tag]
      return store.updateTask(activeProject.value!.id, id, { tags })
    }),
  )
}

async function bulkRemoveTag(tag: string) {
  if (!activeProject.value || !targetIds.value.length) return
  const ids = [...targetIds.value]
  await Promise.all(
    ids.map((id) => {
      const t = store.tasks.find((x) => x.id === id)
      if (!t) return Promise.resolve()
      return store.updateTask(activeProject.value!.id, id, {
        tags: t.tags.filter((x) => x !== tag),
      })
    }),
  )
}

async function bulkDelete() {
  if (!activeProject.value || !targetIds.value.length) return
  const ids = [...targetIds.value]
  selectedIds.value = new Set()
  await Promise.all(ids.map((id) => store.deleteTask(activeProject.value!.id, id)))
}

useKeyboard({
  hasProject: () => !!activeProject.value,
  isModalOpen: () =>
    !!(
      selectedTask.value ||
      isCreatingTask.value ||
      showSettings.value ||
      showShortcuts.value ||
      projectPrompt.value ||
      showBulkTags.value ||
      showBulkColor.value ||
      bulkPickMode.value ||
      bulkDateMode.value
    ),
  isBulkModalOpen: () => !!(showBulkTags.value || showBulkColor.value || bulkPickMode.value || bulkDateMode.value),
  visibleBuckets: visibleColumnBuckets,
  filteredTasks: () => filteredTasks.value,
  focusedTaskId,
  selectedIds,
  targetIds,
  onQuickAdd: () => openCreateModal(),
  onFocusSearch: () => topBarRef.value?.focusSearch(),
  onToggleShortcuts: () => {
    showShortcuts.value = !showShortcuts.value
  },
  onCloseModals: () => {
    selectedTask.value = null
    isCreatingTask.value = false
    showSettings.value = false
    showShortcuts.value = false
    projectPrompt.value = null
    showBulkTags.value = false
    showBulkColor.value = false
    bulkPickMode.value = null
    bulkDateMode.value = null
  },
  onOpenTask: (task) => {
    selectedTask.value = task
  },
  onToggleDone: handleToggleDone,
  onBulkUpdate: bulkUpdate,
  onOpenBulkTags: () => {
    showBulkTags.value = true
  },
  onOpenBulkColor: () => {
    showBulkColor.value = true
  },
  onOpenBulkPick: (mode) => {
    bulkPickMode.value = mode
  },
})

async function handleProjectPrompt(value: string) {
  if (!projectPrompt.value) return
  if (projectPrompt.value.mode === 'create') {
    await store.createProject(value)
  } else if (projectPrompt.value.mode === 'rename' && projectPrompt.value.projectId) {
    await store.renameProject(projectPrompt.value.projectId, value)
  }
}

const activeProject = computed(
  () => store.projects.find((p) => p.id === store.activeProjectId) ?? null,
)

watch(
  activeProject,
  (proj) => {
    const clean = proj?.title.replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').trim()
    document.title = clean ? `${clean} - Tasks` : 'Tasks'
  },
  { immediate: true },
)

function withinDays(iso: string | null | undefined, days: number): boolean {
  if (!iso) return false
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return false
  return Date.now() - ms <= days * 86_400_000
}

const filteredTasks = computed(() => {
  const q = filterText.value.trim().toLowerCase()
  if (!q) return store.tasks
  const tokens = q.split(/\s+/)
  return store.tasks.filter((t) =>
    tokens.every((tok) => {
      if (tok.startsWith('#')) return t.tags.some((tag) => tag.includes(tok.slice(1)))
      if (tok === '!important') return t.priority === 'high' || t.priority === 'urgent'
      const pMap: Record<string, string> = { '!p0': 'none', '!p1': 'low', '!p2': 'medium', '!p3': 'high', '!p4': 'urgent' }
      if (tok in pMap) return t.priority === pMap[tok]
      if (tok.startsWith('!')) return t.priority === tok.slice(1)
      const recentMatch = tok.match(/^recent:(\d+)d$/)
      if (recentMatch) return withinDays(t.created_at, Number(recentMatch[1]))
      const reviewMatch = tok.match(/^review:(\d+)d$/)
      if (reviewMatch) return t.status === 'done' && withinDays(t.updated_at, Number(reviewMatch[1]))
      if (tok === 'due:today') return t.due_date === new Date().toISOString().slice(0, 10)
      const dueDaysMatch = tok.match(/^due:(\d+)d$/)
      if (dueDaysMatch) {
        const days = Math.max(1, Number(dueDaysMatch[1]))
        const cutoff = new Date(Date.now() + (days - 1) * 86_400_000).toISOString().slice(0, 10)
        return !!t.due_date && t.status !== 'done' && t.due_date <= cutoff
      }
      if (tok === 'due:overdue') {
        return !!t.due_date && t.status !== 'done' && t.due_date < new Date().toISOString().slice(0, 10)
      }
      if (tok.startsWith('due:')) return t.due_date === tok.slice(4)
      if (tok === 'plan:today') {
        return (
          !!t.planned_date &&
          t.status !== 'done' &&
          /^\d{4}-\d{2}-\d{2}$/.test(t.planned_date) &&
          t.planned_date <= new Date().toISOString().slice(0, 10)
        )
      }
      if (tok === 'plan:overdue') {
        return (
          !!t.planned_date &&
          t.status !== 'done' &&
          /^\d{4}-\d{2}-\d{2}$/.test(t.planned_date) &&
          t.planned_date < new Date().toISOString().slice(0, 10)
        )
      }
      const planDaysMatch = tok.match(/^plan:(\d+)d$/)
      if (planDaysMatch) {
        const days = Math.max(1, Number(planDaysMatch[1]))
        const cutoff = new Date(Date.now() + (days - 1) * 86_400_000).toISOString().slice(0, 10)
        return (
          !!t.planned_date &&
          t.status !== 'done' &&
          /^\d{4}-\d{2}-\d{2}$/.test(t.planned_date) &&
          t.planned_date <= cutoff
        )
      }
      if (tok.startsWith('plan:')) return t.planned_date === tok.slice(5)
      return t.title.toLowerCase().includes(tok) || t.body.toLowerCase().includes(tok)
    }),
  )
})

async function handleMoveTask(task: Task, targetBucket: string, position?: number) {
  if (!activeProject.value) return
  const updates: Partial<Task> = { status: targetBucket }
  if (position !== undefined) updates.position = position
  await store.updateTask(activeProject.value.id, task.id, updates)
}

function toggleSelectTask(task: Task) {
  const next = new Set(selectedIds.value)
  if (next.has(task.id)) next.delete(task.id)
  else next.add(task.id)
  selectedIds.value = next
}

async function handleToggleDone(task: Task) {
  if (!activeProject.value) return
  const target = task.status === 'done' ? (activeProject.value.buckets[0] ?? 'todo') : 'done'
  await store.updateTask(activeProject.value.id, task.id, { status: target })
}

async function handleToggleSubtask(task: Task, lineIdx: number) {
  if (!activeProject.value) return
  const lines = task.body.split('\n')
  const line = lines[lineIdx]
  if (!line) return
  lines[lineIdx] = line.replace(/^(- )\[([ xX])\]/, (_m, prefix, state) =>
    state.toLowerCase() === 'x' ? `${prefix}[ ]` : `${prefix}[x]`,
  )
  await store.updateTask(activeProject.value.id, task.id, { body: lines.join('\n') })
}

async function handleSaveTask(updates: Partial<Task>) {
  if (!activeProject.value) return
  if (isCreatingTask.value) {
    const bucket = updates.status || activeProject.value.buckets[0] || 'todo'
    const maxPos = store.tasks
      .filter((t) => t.status === bucket)
      .reduce((m, t) => Math.max(m, t.position), 0)
    await store.createTask(activeProject.value.id, { ...updates, position: maxPos + 1000 })
    isCreatingTask.value = false
    return
  }
  if (!selectedTask.value) return
  const taskId = selectedTask.value.id
  const updated = await store.updateTask(activeProject.value.id, taskId, updates)
  if (selectedTask.value?.id === taskId) {
    selectedTask.value = updated
  }
}

async function handleDeleteTask() {
  if (!activeProject.value || !selectedTask.value) return
  await store.deleteTask(activeProject.value.id, selectedTask.value.id)
  selectedTask.value = null
}

function toggleFilter(token: string) {
  const current = filterText.value.trim()
  const parts = current ? current.split(/\s+/) : []
  if (parts.includes(token)) {
    filterText.value = parts.filter((p) => p !== token).join(' ')
    return
  }
  if (token.startsWith('review:') && !store.showDone) {
    store.toggleHiddenColumn('done')
  }
  filterText.value = [...parts, token].join(' ')
}
</script>

<template>
  <div class="layout">
    <TopBar
      ref="topBarRef"
      v-model:filter-text="filterText"
      :project-title="activeProject?.title ?? 'Create or select a project'"
      :has-project="!!activeProject"
      @toggle-sidebar="sidebarOpen = !sidebarOpen"
      @toggle-filter="toggleFilter"
      @add-task="openCreateModal()"
      @open-shortcuts="showShortcuts = true"
    />

    <div class="main-body">
      <ProjectSidebar
        v-if="sidebarOpen"
        :projects="store.projects"
        :active-project-id="store.activeProjectId"
        @open="openProject"
        @rename="(id, title) => (projectPrompt = { mode: 'rename', projectId: id, initial: title })"
        @reorder="store.reorderProjects($event)"
        @create="projectPrompt = { mode: 'create' }"
        @open-settings="showSettings = true"
      />

      <main class="board-area">
        <SettingsView v-if="showSettings" @close="showSettings = false" />
        <KanbanBoard
          v-else-if="activeProject"
          :project="activeProject"
          :tasks="filteredTasks"
          :focused-task-id="focusedTaskId"
          :selected-ids="selectedIds"
          @move="handleMoveTask"
          @reorder-buckets="store.reorderBuckets(activeProject.id, $event)"
          @add-bucket="store.addBucket(activeProject.id, $event)"
          @rename-bucket="(from, to) => store.renameBucket(activeProject!.id, from, to)"
          @remove-bucket="store.removeBucket(activeProject.id, $event)"
          @open="selectedTask = $event"
          @add-task="openCreateModal($event)"
          @toggle-done="handleToggleDone"
          @toggle-select="toggleSelectTask"
          @toggle-subtask="handleToggleSubtask"
          @select-many="(ids) => (selectedIds = new Set(ids))"
          @filter="toggleFilter"
        />
      </main>
    </div>

    <TaskModal
      v-if="(selectedTask || isCreatingTask) && activeProject"
      :task="selectedTask"
      :buckets="activeProject.buckets"
      :default-bucket="createBucket"
      @close="selectedTask = null; isCreatingTask = false; createBucket = undefined"
      @save="handleSaveTask"
      @delete="handleDeleteTask"
    />

    <ShortcutsModal v-if="showShortcuts" @close="showShortcuts = false" />

    <PromptModal
      v-if="projectPrompt"
      :title="projectPrompt.mode === 'create' ? 'New Project' : 'Rename Project'"
      :initial-value="projectPrompt.initial"
      placeholder="Project name..."
      @close="projectPrompt = null"
      @submit="handleProjectPrompt"
    />

    <BulkColorModal
      v-if="showBulkColor && targetIds.length > 0"
      @close="showBulkColor = false"
      @select="(color) => bulkUpdate({ color })"
    />

    <BulkTagModal
      v-if="showBulkTags && targetIds.length > 0"
      :selected-tasks="selectedTasksList"
      :all-tags="allProjectTags"
      @close="showBulkTags = false"
      @add-tag="bulkAddTag"
      @remove-tag="bulkRemoveTag"
    />

    <BulkPickModal
      v-if="bulkPickMode && activeProject && targetIds.length > 0"
      :title="
        bulkPickMode === 'column'
          ? 'Move to Column'
          : bulkPickMode === 'project'
            ? 'Move to Project'
            : 'Set Priority'
      "
      :items="
        bulkPickMode === 'column'
          ? activeProject.buckets.map((b) => ({ id: b, label: b }))
          : bulkPickMode === 'project'
            ? store.projects.filter((x) => x.id !== activeProject!.id).map((p) => ({ id: p.id, label: p.title }))
            : [
                { id: 'none', label: 'None' },
                { id: 'low', label: 'Low' },
                { id: 'medium', label: 'Medium' },
                { id: 'high', label: 'High' },
                { id: 'urgent', label: 'Urgent' },
              ]
      "
      @close="bulkPickMode = null"
      @select="
        (id) =>
          bulkUpdate(
            bulkPickMode === 'column'
              ? { status: id }
              : bulkPickMode === 'project'
                ? { project_id: id }
                : { priority: id },
          )
      "
    />

    <BulkDateModal
      v-if="bulkDateMode && targetIds.length > 0"
      :title="bulkDateMode === 'due' ? 'Set Due Date' : 'Set Planned Date'"
      @close="bulkDateMode = null"
      @select="(date) => bulkUpdate(bulkDateMode === 'due' ? { due_date: date } : { planned_date: date })"
    />

    <BulkActionBar
      v-if="selectedIds.size > 0 && activeProject"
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
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
  font-family: Inter, system-ui, -apple-system, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  color: var(--theme-text-main);
  background: var(--theme-bg-base);
}
.main-body {
  display: flex;
  flex: 1;
  overflow: hidden;
}
.board-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}
</style>

<style>
html,
body {
  margin: 0;
  padding: 0;
}
</style>
