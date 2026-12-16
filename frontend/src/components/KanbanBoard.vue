<script setup lang="ts">
import { ref } from 'vue'
import { GripVertical, Plus, X } from 'lucide-vue-next'
import type { Project, Task } from '../stores/vault'
import TaskCard from './TaskCard.vue'

const props = defineProps<{
  project: Project
  tasks: Task[]
}>()

const emit = defineEmits<{
  (e: 'move', task: Task, targetBucket: string): void
  (e: 'reorder-buckets', buckets: string[]): void
  (e: 'add-bucket', name: string): void
  (e: 'rename-bucket', from: string, to: string): void
  (e: 'remove-bucket', name: string): void
  (e: 'open', task: Task): void
}>()

const draggedTask = ref<Task | null>(null)
const draggedBucket = ref<string | null>(null)
const newBucketName = ref('')
const editingBucket = ref<string | null>(null)
const editingName = ref('')

function startRename(bucket: string) {
  editingBucket.value = bucket
  editingName.value = bucket
}

function commitRename(bucket: string) {
  const next = editingName.value.trim()
  editingBucket.value = null
  if (next && next !== bucket) {
    emit('rename-bucket', bucket, next)
  }
}

function submitNewBucket() {
  const name = newBucketName.value.trim()
  if (!name) return
  emit('add-bucket', name)
  newBucketName.value = ''
}

function onDrop(targetBucket: string) {
  if (draggedBucket.value && draggedBucket.value !== targetBucket) {
    const next = [...props.project.buckets]
    const fromIdx = next.indexOf(draggedBucket.value)
    const toIdx = next.indexOf(targetBucket)
    if (fromIdx !== -1 && toIdx !== -1) {
      next.splice(fromIdx, 1)
      next.splice(toIdx, 0, draggedBucket.value)
      emit('reorder-buckets', next)
    }
  } else if (draggedTask.value && draggedTask.value.status !== targetBucket) {
    emit('move', draggedTask.value, targetBucket)
  }
  draggedTask.value = null
  draggedBucket.value = null
}
</script>

<template>
  <div class="board">
    <section
      v-for="bucket in project.buckets"
      :key="bucket"
      class="column"
      @dragover.prevent
      @drop="onDrop(bucket)"
    >
      <header
        class="column-header"
        draggable="true"
        @dragstart="draggedBucket = bucket"
      >
        <div class="column-title">
          <GripVertical :size="14" class="grip" />
          <input
            v-if="editingBucket === bucket"
            v-model="editingName"
            class="rename-input"
            autofocus
            @blur="commitRename(bucket)"
            @keydown.enter="commitRename(bucket)"
            @keydown.esc="editingBucket = null"
          />
          <h3 v-else title="Double-click to rename" @dblclick="startRename(bucket)">
            {{ bucket }}
          </h3>
        </div>
        <div class="column-actions">
          <span class="count">{{ tasks.filter((t) => t.status === bucket).length }}</span>
          <button
            v-if="project.buckets.length > 1"
            class="col-remove"
            title="Remove column"
            @click="emit('remove-bucket', bucket)"
          >
            <X :size="13" />
          </button>
        </div>
      </header>

      <div class="cards">
        <TaskCard
          v-for="task in tasks.filter((t) => t.status === bucket)"
          :key="task.id"
          :task="task"
          @dragstart="draggedTask = $event"
          @open="emit('open', $event)"
        />
      </div>
    </section>

    <form class="add-column" @submit.prevent="submitNewBucket">
      <input v-model="newBucketName" type="text" placeholder="Add column..." />
      <button type="submit" title="Add column">
        <Plus :size="15" />
      </button>
    </form>
  </div>
</template>

<style scoped>
.board {
  display: flex;
  overflow-x: auto;
  flex: 1;
  align-items: stretch;
  border-top: 1px solid var(--theme-border);
}
.column {
  min-width: 280px;
  flex: 1;
  background: var(--theme-bg-column);
  border-right: 1px solid var(--theme-border);
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.column:last-child {
  border-right: none;
}
.column-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: grab;
}
.column-title {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.grip {
  color: var(--theme-text-muted);
  opacity: 0.7;
}
.column-header h3 {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--theme-text-main);
}
.count {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--theme-text-muted);
  background: var(--theme-bg-card);
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
}
.quick-add {
  display: flex;
  gap: 0.35rem;
}
.quick-add input {
  flex: 1;
  min-width: 0;
  font-size: 0.85rem;
  padding: 0.4rem 0.55rem;
  border: 1px solid var(--theme-border);
  border-radius: 6px;
  background: var(--theme-bg-card);
  color: var(--theme-text-input);
}
.quick-add button {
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
.cards {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  overflow-y: auto;
}
.column-actions {
  display: flex;
  align-items: center;
  gap: 0.3rem;
}
.col-remove {
  background: transparent;
  border: none;
  color: var(--theme-text-muted);
  cursor: pointer;
  padding: 0.1rem;
  display: inline-flex;
  opacity: 0.6;
}
.col-remove:hover {
  opacity: 1;
}
.rename-input {
  font-size: 0.85rem;
  font-weight: 600;
  padding: 0.15rem 0.35rem;
  border: 1px solid var(--theme-primary);
  border-radius: 4px;
  background: var(--theme-bg-card);
  color: var(--theme-text-input);
  width: 120px;
}
.add-column {
  min-width: 200px;
  padding: 0.75rem;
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
  font-size: 0.85rem;
}
.add-column button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--theme-primary);
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 0.42rem 0.5rem;
  cursor: pointer;
}
</style>
