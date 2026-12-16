<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { onKeyStroke } from '@vueuse/core'
import { Archive, Check, Folder, Menu, Plus, Search, Settings, Tag, Trash2, X } from 'lucide-vue-next'
import BulkColorModal from './components/BulkColorModal.vue'
import BulkTagModal from './components/BulkTagModal.vue'
import KanbanBoard from './components/KanbanBoard.vue'
import PromptModal from './components/PromptModal.vue'
import SettingsModal from './components/SettingsModal.vue'
import TaskModal from './components/TaskModal.vue'
import { useVaultStore, type Task } from './stores/vault'

const store = useVaultStore()
const route = useRoute()
const router = useRouter()
const filterText = ref('')
const selectedTask = ref<Task | null>(null)
const isCreatingTask = ref(false)
const createBucket = ref<string | undefined>(undefined)
const showSettings = ref(false)
const showBulkTags = ref(false)
const showBulkColor = ref(false)
const sidebarOpen = ref(true)
const draggedProjectId = ref<string | null>(null)
const projectOrderVersion = ref(0)
const focusedTaskId = ref<string | null>(null)
const selectedIds = ref<Set<string>>(new Set())
const projectPrompt = ref<{
  mode: 'create' | 'rename' | 'bulk-tag'
  projectId?: string
  initial?: string
} | null>(null)
const searchInputRef = ref<HTMLInputElement | null>(null)

onMounted(async () => {
  await router.isReady()
  const paramId = route.params.projectId as string | undefined
  await store.loadProjects(paramId)
  if (store.activeProjectId && store.activeProjectId !== paramId) {
    router.replace({ name: 'project', params: { projectId: store.activeProjectId } })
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
  store.selectProject(projectId)
  router.push({ name: 'project', params: { projectId } })
}

function isTypingInInput(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement | null)?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

function openCreateModal(bucket?: string) {
  createBucket.value = bucket
  isCreatingTask.value = true
}

onKeyStroke('q', (e) => {
  if (isTypingInInput(e) || selectedTask.value || isCreatingTask.value || !activeProject.value) return
  e.preventDefault()
  openCreateModal()
})

onKeyStroke('/', (e) => {
  if (isTypingInInput(e) || selectedTask.value) return
  e.preventDefault()
  searchInputRef.value?.focus()
})

onKeyStroke('Escape', () => {
  if (selectedTask.value || isCreatingTask.value || showSettings.value || projectPrompt.value) {
    selectedTask.value = null
    isCreatingTask.value = false
    showSettings.value = false
    projectPrompt.value = null
  } else if (selectedIds.value.size > 0) {
    selectedIds.value = new Set()
  } else if (focusedTaskId.value) {
    focusedTaskId.value = null
  } else if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
})

function visibleColumnBuckets(): string[] {
  if (!activeProject.value) return []
  return activeProject.value.buckets.filter((b) => {
    const l = b.toLowerCase()
    if (l === 'done' && !store.showDone) return false
    if (l === 'archive' && !store.showArchive) return false
    return true
  })
}

function moveFocus(dir: 'up' | 'down' | 'left' | 'right') {
  const buckets = visibleColumnBuckets()
  if (!buckets.length) return
  const current = filteredTasks.value.find((t) => t.id === focusedTaskId.value)
  if (!current) {
    const first = filteredTasks.value.find((t) => buckets.includes(t.status))
    if (first) focusedTaskId.value = first.id
    return
  }
  if (dir === 'up' || dir === 'down') {
    const col = filteredTasks.value.filter((t) => t.status === current.status)
    const idx = col.findIndex((t) => t.id === current.id)
    const nextIdx = dir === 'down' ? Math.min(col.length - 1, idx + 1) : Math.max(0, idx - 1)
    if (col[nextIdx]) focusedTaskId.value = col[nextIdx].id
  } else {
    const bIdx = buckets.indexOf(current.status)
    const step = dir === 'right' ? 1 : -1
    for (let i = bIdx + step; i >= 0 && i < buckets.length; i += step) {
      const col = filteredTasks.value.filter((t) => t.status === buckets[i])
      if (col.length) {
        focusedTaskId.value = col[0].id
        break
      }
    }
  }
}

onKeyStroke(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'], (e) => {
  if (isTypingInInput(e) || selectedTask.value || isCreatingTask.value) return
  e.preventDefault()
  const map = {
    ArrowDown: 'down',
    ArrowUp: 'up',
    ArrowLeft: 'left',
    ArrowRight: 'right',
  } as const
  moveFocus(map[e.key as keyof typeof map])
})

onKeyStroke(' ', (e) => {
  if (isTypingInInput(e) || selectedTask.value || isCreatingTask.value || !focusedTaskId.value) return
  e.preventDefault()
  const next = new Set(selectedIds.value)
  if (next.has(focusedTaskId.value)) next.delete(focusedTaskId.value)
  else next.add(focusedTaskId.value)
  selectedIds.value = next
})

onKeyStroke(['Enter', 'e'], (e) => {
  if (isTypingInInput(e) || selectedTask.value || isCreatingTask.value || !focusedTaskId.value) return
  const target = filteredTasks.value.find((t) => t.id === focusedTaskId.value)
  if (target) {
    e.preventDefault()
    selectedTask.value = target
  }
})

onKeyStroke('V', (e) => {
  if (isTypingInInput(e) || selectedTask.value || isCreatingTask.value) return
  if (selectedIds.value.size > 0) {
    e.preventDefault()
    bulkUpdate({ status: 'done' })
    return
  }
  const target = filteredTasks.value.find((t) => t.id === focusedTaskId.value)
  if (target) {
    e.preventDefault()
    handleToggleDone(target)
  }
})

async function bulkUpdate(updates: Partial<Task>) {
  if (!activeProject.value || !targetIds.value.length) return
  const ids = [...targetIds.value]
  selectedIds.value = new Set()
  await Promise.all(ids.map((id) => store.updateTask(activeProject.value!.id, id, updates)))
  if (updates.project_id && updates.project_id !== activeProject.value.id) {
    store.tasks = store.tasks.filter((t) => !ids.includes(t.id))
  }
}

const allProjectTags = computed(() => {
  const set = new Set<string>()
  for (const t of store.tasks) {
    for (const tag of t.tags) set.add(tag)
  }
  return [...set].sort()
})

const targetIds = computed(() => {
  if (selectedIds.value.size > 0) return [...selectedIds.value]
  return focusedTaskId.value ? [focusedTaskId.value] : []
})

const selectedTasksList = computed(() =>
  store.tasks.filter((t) => targetIds.value.includes(t.id)),
)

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

onKeyStroke(['t', 'c', 'A', 'Delete', 'Backspace', '0', '1', '2', '3', '4'], (e) => {
  if (
    isTypingInInput(e) ||
    selectedTask.value ||
    isCreatingTask.value ||
    showBulkTags.value ||
    showBulkColor.value ||
    targetIds.value.length === 0
  )
    return
  e.preventDefault()
  if (e.key === 't') showBulkTags.value = true
  else if (e.key === 'c') showBulkColor.value = true
  else if (e.key === 'A') bulkUpdate({ status: 'archive' })
  else if (e.key === 'Delete' || e.key === 'Backspace') bulkDelete()
  else if (e.key === '0') bulkUpdate({ priority: 'none' })
  else if (e.key === '1') bulkUpdate({ priority: 'low' })
  else if (e.key === '2') bulkUpdate({ priority: 'medium' })
  else if (e.key === '3') bulkUpdate({ priority: 'high' })
  else if (e.key === '4') bulkUpdate({ priority: 'urgent' })
})

function addProject() {
  projectPrompt.value = { mode: 'create' }
}

function renameProject(projectId: string, currentTitle: string) {
  projectPrompt.value = { mode: 'rename', projectId, initial: currentTitle }
}

async function handleProjectPrompt(value: string) {
  if (!projectPrompt.value) return
  if (projectPrompt.value.mode === 'create') {
    await store.createProject(value)
  } else if (projectPrompt.value.mode === 'rename' && projectPrompt.value.projectId) {
    await store.renameProject(projectPrompt.value.projectId, value)
  } else if (projectPrompt.value.mode === 'bulk-tag') {
    await bulkAddTag(value)
  }
}

const orderedProjects = computed(() => {
  void projectOrderVersion.value
  const saved: string[] = JSON.parse(localStorage.getItem('my-notes-project-order') || '[]')
  if (!saved.length) return store.projects
  return [...store.projects].sort((a, b) => {
    const ia = saved.indexOf(a.id)
    const ib = saved.indexOf(b.id)
    if (ia === -1 && ib === -1) return 0
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  })
})

function onDropProject(targetId: string) {
  const fromId = draggedProjectId.value
  draggedProjectId.value = null
  if (!fromId || fromId === targetId) return
  const ids = orderedProjects.value.map((p) => p.id)
  const fromIdx = ids.indexOf(fromId)
  if (fromIdx === -1) return
  ids.splice(fromIdx, 1)
  const toIdx = ids.indexOf(targetId)
  if (toIdx === -1) return
  ids.splice(toIdx, 0, fromId)
  localStorage.setItem('my-notes-project-order', JSON.stringify(ids))
  projectOrderVersion.value++
}

const activeProject = computed(
  () => store.projects.find((p) => p.id === store.activeProjectId) ?? null,
)

const filteredTasks = computed(() => {
  const q = filterText.value.trim().toLowerCase()
  if (!q) return store.tasks
  const tokens = q.split(/\s+/)
  return store.tasks.filter((t) =>
    tokens.every((tok) => {
      if (tok.startsWith('#')) {
        return t.tags.some((tag) => tag.includes(tok.slice(1)))
      }
      if (tok.startsWith('!')) {
        return t.priority === tok.slice(1)
      }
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

async function handleReorderBuckets(buckets: string[]) {
  if (!activeProject.value) return
  await store.reorderBuckets(activeProject.value.id, buckets)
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
    await store.createTask(activeProject.value.id, updates)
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

function appendFilter(token: string) {
  const current = filterText.value.trim()
  const parts = current ? current.split(/\s+/) : []
  if (!parts.includes(token)) {
    filterText.value = [...parts, token].join(' ')
  }
}
</script>

<template>
  <div class="layout">
    <header class="topbar">
      <div class="topbar-left">
        <button class="menu-btn" title="Toggle sidebar" @click="sidebarOpen = !sidebarOpen">
          <Menu :size="18" />
        </button>
        <h2>{{ activeProject?.title ?? 'Create or select a project' }}</h2>
        <div class="search-box">
          <Search :size="15" class="search-icon" />
          <input
            ref="searchInputRef"
            v-model="filterText"
            type="search"
            placeholder="Filter (text, #tag, !priority) — press /"
          />
        </div>
      </div>
      <button
        v-if="activeProject"
        class="add-task-btn"
        title="Add task (q)"
        @click="isCreatingTask = true"
      >
        <Plus :size="16" /> Add task
      </button>
    </header>

    <div class="main-body">
      <aside v-if="sidebarOpen" class="sidebar">
        <ul class="project-list">
          <li
            v-for="p in orderedProjects"
            :key="p.id"
            :class="{ active: p.id === store.activeProjectId }"
            draggable="true"
            title="Double-click to rename, drag to reorder"
            @dragstart="draggedProjectId = p.id"
            @dragover.prevent
            @drop="onDropProject(p.id)"
            @dragend="draggedProjectId = null"
            @click="openProject(p.id)"
            @dblclick="renameProject(p.id, p.title)"
          >
            <Folder :size="15" />
            <span>{{ p.title }}</span>
          </li>
          <li class="add-project-item" @click="addProject">
            <Plus :size="15" />
            <span>New project</span>
          </li>
        </ul>

        <button class="settings-btn" title="Settings" @click="showSettings = true">
          <Settings :size="16" />
          <span>Settings</span>
        </button>
      </aside>

      <main class="board-area">
        <KanbanBoard
          v-if="activeProject"
          :project="activeProject"
          :tasks="filteredTasks"
          :focused-task-id="focusedTaskId"
          :selected-ids="selectedIds"
          @move="handleMoveTask"
          @reorder-buckets="handleReorderBuckets"
          @add-bucket="store.addBucket(activeProject.id, $event)"
          @rename-bucket="(from, to) => store.renameBucket(activeProject!.id, from, to)"
          @remove-bucket="store.removeBucket(activeProject.id, $event)"
          @open="selectedTask = $event"
          @add-task="openCreateModal($event)"
          @toggle-done="handleToggleDone"
          @toggle-subtask="handleToggleSubtask"
          @select-many="(ids) => (selectedIds = new Set(ids))"
          @filter="appendFilter"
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

    <SettingsModal v-if="showSettings" @close="showSettings = false" />

    <PromptModal
      v-if="projectPrompt"
      :title="
        projectPrompt.mode === 'create'
          ? 'New Project'
          : projectPrompt.mode === 'rename'
            ? 'Rename Project'
            : 'Add Tag to Selected'
      "
      :initial-value="projectPrompt.initial"
      :placeholder="projectPrompt.mode === 'bulk-tag' ? 'tag-name' : 'Project name...'"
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

    <div v-if="selectedIds.size > 0 && activeProject" class="bulk-bar">
      <span class="bulk-count">{{ selectedIds.size }} selected</span>
      <span class="bulk-divider" />
      <select @change="(e) => { const v = (e.target as HTMLSelectElement).value; if (v) bulkUpdate({ status: v }); (e.target as HTMLSelectElement).value = '' }">
        <option value="">Column...</option>
        <option v-for="b in activeProject.buckets" :key="b" :value="b">{{ b }}</option>
      </select>
      <select @change="(e) => { const v = (e.target as HTMLSelectElement).value; if (v) bulkUpdate({ project_id: v }); (e.target as HTMLSelectElement).value = '' }">
        <option value="">Project...</option>
        <option v-for="p in store.projects.filter((x) => x.id !== activeProject!.id)" :key="p.id" :value="p.id">{{ p.title }}</option>
      </select>
      <select @change="(e) => { const v = (e.target as HTMLSelectElement).value; if (v) bulkUpdate({ priority: v }); (e.target as HTMLSelectElement).value = '' }">
        <option value="">Priority...</option>
        <option value="none">none (0)</option>
        <option value="low">low (1)</option>
        <option value="medium">medium (2)</option>
        <option value="high">high (3)</option>
        <option value="urgent">urgent (4)</option>
      </select>
      <button type="button" class="bulk-btn" title="Set color (c)" @click="showBulkColor = true">
        Color
      </button>
      <button type="button" class="bulk-btn" title="Edit tags (t)" @click="showBulkTags = true">
        <Tag :size="14" /> Tag
      </button>
      <button type="button" class="bulk-btn primary" title="Mark done (Shift+V)" @click="bulkUpdate({ status: 'done' })">
        <Check :size="14" /> Done
      </button>
      <button type="button" class="bulk-btn" title="Archive (Shift+A)" @click="bulkUpdate({ status: 'archive' })">
        <Archive :size="14" /> Archive
      </button>
      <button type="button" class="bulk-btn danger" title="Delete (Del)" @click="bulkDelete">
        <Trash2 :size="14" /> Delete
      </button>
      <button type="button" class="bulk-clear" title="Clear selection (Esc)" @click="selectedIds = new Set()">
        <X :size="15" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
  font-family: Inter, system-ui, -apple-system, sans-serif;
  color: var(--theme-text-main);
  background: var(--theme-bg-base);
}
.main-body {
  display: flex;
  flex: 1;
  overflow: hidden;
}
.sidebar {
  width: 240px;
  background: var(--theme-bg-base);
  border-right: 1px solid var(--theme-border);
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.settings-btn {
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--theme-text-muted);
  padding: 0.45rem 0.6rem;
  border-radius: 6px;
  font-size: 0.9rem;
}
.settings-btn:hover {
  background: var(--theme-bg-card);
  color: var(--theme-text-main);
}
.new-project {
  display: flex;
  gap: 0.35rem;
}
.project-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.project-list li {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.6rem;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.9rem;
  color: var(--theme-text-muted);
}
.project-list li:hover {
  background: var(--theme-bg-card);
}
.project-list li.active {
  background: var(--theme-primary);
  color: #fff;
  font-weight: 600;
}
.project-list li.add-project-item {
  margin-top: 0.25rem;
  opacity: 0.75;
}
.project-list li.add-project-item:hover {
  opacity: 1;
}
.board-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}
.topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.85rem 1.25rem;
  border-bottom: 1px solid var(--theme-border);
  gap: 1rem;
}
.topbar-left {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.menu-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--theme-text-muted);
  padding: 0.25rem;
  border-radius: 6px;
  display: inline-flex;
}
.menu-btn:hover {
  background: var(--theme-bg-column);
}
.add-task-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  background: var(--theme-primary);
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 0.45rem 0.85rem;
  font-size: 0.85rem;
  font-weight: 500;
  cursor: pointer;
}
.topbar h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 600;
}
.search-box {
  position: relative;
  display: flex;
  align-items: center;
}
.search-icon {
  position: absolute;
  left: 0.6rem;
  color: var(--theme-text-muted);
  pointer-events: none;
}
.search-box input {
  width: 280px;
  padding: 0.4rem 0.6rem 0.4rem 2rem;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-card);
  color: var(--theme-text-input);
  border-radius: 6px;
  font-size: 0.85rem;
}
.bulk-bar {
  position: fixed;
  bottom: 1.5rem;
  left: 50%;
  transform: translateX(-50%);
  background: var(--theme-bg-card);
  color: var(--theme-text-main);
  border: 1px solid var(--theme-border);
  border-radius: 999px;
  padding: 0.45rem 0.75rem 0.45rem 1rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
  backdrop-filter: blur(8px);
  z-index: 40;
  font-size: 0.85rem;
}
.bulk-count {
  font-weight: 600;
  color: var(--theme-primary);
}
.bulk-divider {
  width: 1px;
  height: 18px;
  background: var(--theme-border);
}
.bulk-bar select,
.bulk-btn {
  padding: 0.3rem 0.65rem;
  border-radius: 999px;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-column);
  color: var(--theme-text-main);
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}
.bulk-btn.primary {
  background: var(--theme-primary);
  border-color: var(--theme-primary);
  color: #fff;
}
.bulk-btn.danger {
  color: #dc2626;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.bulk-clear {
  background: transparent;
  border: none;
  color: var(--theme-text-muted);
  cursor: pointer;
  display: inline-flex;
  padding: 0.2rem;
}
</style>

<style>
html,
body {
  margin: 0;
  padding: 0;
}
</style>
