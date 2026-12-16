<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { onKeyStroke } from '@vueuse/core'
import { Folder, Menu, Plus, Search, Settings } from 'lucide-vue-next'
import KanbanBoard from './components/KanbanBoard.vue'
import SettingsModal from './components/SettingsModal.vue'
import TaskModal from './components/TaskModal.vue'
import { useVaultStore, type Task } from './stores/vault'

const store = useVaultStore()
const filterText = ref('')
const newProjectTitle = ref('')
const selectedTask = ref<Task | null>(null)
const isCreatingTask = ref(false)
const showSettings = ref(false)
const sidebarOpen = ref(true)
const searchInputRef = ref<HTMLInputElement | null>(null)

onMounted(() => {
  store.loadProjects()
})

function isTypingInInput(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement | null)?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

onKeyStroke('q', (e) => {
  if (isTypingInInput(e) || selectedTask.value || isCreatingTask.value || !activeProject.value) return
  e.preventDefault()
  isCreatingTask.value = true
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

async function addProject() {
  const title = newProjectTitle.value.trim()
  if (!title) return
  await store.createProject(title)
  newProjectTitle.value = ''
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

async function handleMoveTask(task: Task, targetBucket: string) {
  if (!activeProject.value) return
  await store.updateTask(activeProject.value.id, task.id, { status: targetBucket })
}

async function handleReorderBuckets(buckets: string[]) {
  if (!activeProject.value) return
  await store.reorderBuckets(activeProject.value.id, buckets)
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
</script>

<template>
  <div class="layout">
    <aside v-if="sidebarOpen" class="sidebar">
      <div class="brand-row">
        <span class="brand">my-notes</span>
        <button class="settings-btn" title="Settings" @click="showSettings = true">
          <Settings :size="16" />
        </button>
      </div>
      <form class="new-project" @submit.prevent="addProject">
        <input v-model="newProjectTitle" type="text" placeholder="New project..." />
        <button type="submit" title="Create project">
          <Plus :size="16" />
        </button>
      </form>
      <ul class="project-list">
        <li
          v-for="p in store.projects"
          :key="p.id"
          :class="{ active: p.id === store.activeProjectId }"
          @click="store.selectProject(p.id)"
        >
          <Folder :size="15" />
          <span>{{ p.title }}</span>
        </li>
      </ul>
    </aside>

    <main class="board-area">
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
      />
    </main>

    <TaskModal
      v-if="(selectedTask || isCreatingTask) && activeProject"
      :task="selectedTask"
      :buckets="activeProject.buckets"
      @close="selectedTask = null; isCreatingTask = false"
      @save="handleSaveTask"
      @delete="handleDeleteTask"
    />

    <SettingsModal v-if="showSettings" @close="showSettings = false" />
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  height: 100vh;
  font-family: Inter, system-ui, -apple-system, sans-serif;
  color: var(--theme-text-main);
  background: var(--theme-bg-base);
}
.sidebar {
  width: 240px;
  background: var(--theme-bg-column);
  border-right: 1px solid var(--theme-border);
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.brand-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.settings-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--theme-text-muted);
  padding: 0.25rem;
  border-radius: 6px;
}
.settings-btn:hover {
  background: var(--theme-bg-card);
}
.brand {
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--theme-text-main);
}
.new-project {
  display: flex;
  gap: 0.35rem;
}
.new-project input {
  flex: 1;
  min-width: 0;
  padding: 0.38rem 0.55rem;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-card);
  color: var(--theme-text-input);
  border-radius: 6px;
  font-size: 0.85rem;
}
.new-project button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--theme-primary);
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 0 0.55rem;
  cursor: pointer;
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
