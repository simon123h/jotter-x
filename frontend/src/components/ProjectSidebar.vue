<script setup lang="ts">
import { computed, ref } from 'vue'
import { Folder, Plus, Settings } from 'lucide-vue-next'
import { t } from '../stores/i18n'
import type { Project } from '../stores/vault'

const props = defineProps<{
  projects: Project[]
  activeProjectId: string | null
}>()

const emit = defineEmits<{
  (e: 'open', id: string): void
  (e: 'rename', id: string, title: string): void
  (e: 'create'): void
  (e: 'open-settings'): void
}>()

const draggedProjectId = ref<string | null>(null)
const projectOrderVersion = ref(0)

const orderedProjects = computed(() => {
  void projectOrderVersion.value
  const saved: string[] = JSON.parse(localStorage.getItem('my-notes-project-order') || '[]')
  if (!saved.length) return props.projects
  return [...props.projects].sort((a, b) => {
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
</script>

<template>
  <aside class="sidebar">
    <ul class="project-list">
      <li
        v-for="p in orderedProjects"
        :key="p.id"
        :class="{ active: p.id === activeProjectId }"
        draggable="true"
        title="Double-click to rename, drag to reorder"
        @dragstart="draggedProjectId = p.id"
        @dragover.prevent
        @drop="onDropProject(p.id)"
        @dragend="draggedProjectId = null"
        @click="emit('open', p.id)"
        @dblclick="emit('rename', p.id, p.title)"
      >
        <Folder :size="15" />
        <span>{{ p.title }}</span>
      </li>
      <li class="add-project-item" @click="emit('create')">
        <Plus :size="15" />
        <span>{{ t.newProject }}</span>
      </li>
    </ul>

    <button class="settings-btn" :title="t.settings" @click="emit('open-settings')">
      <Settings :size="16" />
      <span>{{ t.settings }}</span>
    </button>
  </aside>
</template>

<style scoped>
.sidebar {
  width: 240px;
  background: var(--theme-bg-base);
  border-right: 1px solid var(--theme-border);
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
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
</style>
