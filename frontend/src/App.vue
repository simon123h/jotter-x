<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useVaultStore } from './stores/vault'

const store = useVaultStore()
const filterText = ref('')
const newProjectTitle = ref('')

async function addProject() {
  const title = newProjectTitle.value.trim()
  if (!title) return
  await store.createProject(title)
  newProjectTitle.value = ''
}

onMounted(() => {
  store.loadProjects()
})

const activeProject = computed(() =>
  store.projects.find((p) => p.id === store.activeProjectId) ?? null,
)

const filteredTasks = computed(() => {
  const q = filterText.value.trim().toLowerCase()
  if (!q) return store.tasks
  return store.tasks.filter(
    (t) =>
      t.title.toLowerCase().includes(q) ||
      t.body.toLowerCase().includes(q) ||
      t.tags.some((tag) => `#${tag}`.includes(q)),
  )
})
</script>

<template>
  <div class="layout">
    <aside class="sidebar">
      <h1>my-notes</h1>
      <form class="new-project" @submit.prevent="addProject">
        <input v-model="newProjectTitle" type="text" placeholder="New project..." />
        <button type="submit">+</button>
      </form>
      <ul>
        <li
          v-for="p in store.projects"
          :key="p.id"
          :class="{ active: p.id === store.activeProjectId }"
          @click="store.selectProject(p.id)"
        >
          {{ p.title }}
        </li>
      </ul>
    </aside>
    <main class="board-area">
      <header class="topbar">
        <h2>{{ activeProject?.title ?? 'Select a project' }}</h2>
        <input v-model="filterText" type="search" placeholder="Filter tasks or #tags..." />
      </header>
      <div v-if="activeProject" class="board">
        <section v-for="bucket in activeProject.buckets" :key="bucket" class="column">
          <h3>{{ bucket }}</h3>
          <div class="cards">
            <article
              v-for="task in filteredTasks.filter((t) => t.status === bucket)"
              :key="task.id"
              class="card"
            >
              <div class="card-title">{{ task.title }}</div>
              <div v-if="task.tags.length" class="tags">
                <span v-for="tag in task.tags" :key="tag">#{{ tag }}</span>
              </div>
            </article>
          </div>
        </section>
      </div>
    </main>
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  height: 100vh;
  font-family: system-ui, sans-serif;
}
.sidebar {
  width: 220px;
  border-right: 1px solid #e2e8f0;
  padding: 1rem;
}
.sidebar ul {
  list-style: none;
  padding: 0;
}
.new-project {
  display: flex;
  gap: 0.35rem;
  margin-bottom: 0.75rem;
}
.new-project input {
  flex: 1;
  min-width: 0;
  padding: 0.35rem 0.5rem;
}
.sidebar li {
  padding: 0.4rem 0.6rem;
  border-radius: 6px;
  cursor: pointer;
}
.sidebar li.active {
  background: #e2e8f0;
  font-weight: 600;
}
.board-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 1rem;
  overflow: hidden;
}
.topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1rem;
}
.board {
  display: flex;
  gap: 1rem;
  overflow-x: auto;
  flex: 1;
}
.column {
  min-width: 260px;
  background: #f8fafc;
  border-radius: 8px;
  padding: 0.75rem;
}
.cards {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.card {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 0.6rem;
}
.tags {
  display: flex;
  gap: 0.4rem;
  font-size: 0.8rem;
  color: #64748b;
  margin-top: 0.3rem;
}
</style>
