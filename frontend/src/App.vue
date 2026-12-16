<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { onKeyStroke } from '@vueuse/core'
import { Folder, Menu, Plus, Search, Settings } from 'lucide-vue-next'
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
const sidebarOpen = ref(true)
const draggedProjectId = ref<string | null>(null)
const projectOrderVersion = ref(0)
const projectPrompt = ref<{ mode: 'create' | 'rename'; projectId?: string; initial?: string } | null>(
  null,
)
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
  if (selectedTask.value || isCreatingTask.value) {
    selectedTask.value = null
    isCreatingTask.value = false
  } else if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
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
  } else if (projectPrompt.value.projectId) {
    await store.renameProject(projectPrompt.value.projectId, value)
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
  const updated = await store.updateTask(activeProject.value.id, selectedTask.value.id, updates)
  selectedTask.value = updated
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
          @move="handleMoveTask"
          @reorder-buckets="handleReorderBuckets"
          @add-bucket="store.addBucket(activeProject.id, $event)"
          @rename-bucket="(from, to) => store.renameBucket(activeProject!.id, from, to)"
          @remove-bucket="store.removeBucket(activeProject.id, $event)"
          @open="selectedTask = $event"
          @add-task="openCreateModal($event)"
          @toggle-done="handleToggleDone"
          @toggle-subtask="handleToggleSubtask"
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
      :title="projectPrompt.mode === 'create' ? 'New Project' : 'Rename Project'"
      :initial-value="projectPrompt.initial"
      placeholder="Project name..."
      @close="projectPrompt = null"
      @submit="handleProjectPrompt"
    />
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
</style>

<style>
html,
body {
  margin: 0;
  padding: 0;
}
</style>
