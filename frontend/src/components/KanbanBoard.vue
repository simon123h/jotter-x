<script setup lang="ts">
import { ref } from 'vue'
import { Plus } from 'lucide-vue-next'
import type { Project, Task } from '../stores/vault'
import { parseQuickAdd } from '../utils/quickAdd'
import TaskCard from './TaskCard.vue'

const props = defineProps<{
  project: Project
  tasks: Task[]
}>()

const emit = defineEmits<{
  (e: 'create', bucket: string, payload: Partial<Task>): void
  (e: 'move', task: Task, targetBucket: string): void
  (e: 'reorder-buckets', buckets: string[]): void
  (e: 'open', task: Task): void
}>()

const quickInputs = ref<Record<string, string>>({})
const draggedTask = ref<Task | null>(null)
const draggedBucket = ref<string | null>(null)
const firstInputRef = ref<HTMLInputElement[] | null>(null)

function focusQuickAdd() {
  firstInputRef.value?.[0]?.focus()
}

defineExpose({ focusQuickAdd })

function submitQuickAdd(bucket: string) {
  const raw = (quickInputs.value[bucket] || '').trim()
  if (!raw) return
  const parsed = parseQuickAdd(raw)
  const bucketTasks = props.tasks.filter((t) => t.status === bucket)
  const maxPos = bucketTasks.reduce((m, t) => Math.max(m, t.position), 0)
  emit('create', bucket, {
    ...parsed,
    status: bucket,
    position: maxPos + 1000,
  })
  quickInputs.value[bucket] = ''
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
      v-for="(bucket, idx) in project.buckets"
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
        <h3>{{ bucket }}</h3>
        <span class="count">{{ tasks.filter((t) => t.status === bucket).length }}</span>
      </header>

      <form class="quick-add" @submit.prevent="submitQuickAdd(bucket)">
        <input
          :ref="idx === 0 ? 'firstInputRef' : undefined"
          v-model="quickInputs[bucket]"
          type="text"
          placeholder="Add task... (#tag !high due:YYYY-MM-DD)"
        />
        <button type="submit" title="Add task">
          <Plus :size="16" />
        </button>
      </form>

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
  </div>
</template>

<style scoped>
.board {
  display: flex;
  gap: 1rem;
  overflow-x: auto;
  flex: 1;
  align-items: flex-start;
  padding-bottom: 0.5rem;
}
.column {
  min-width: 290px;
  max-width: 340px;
  flex: 1;
  background: var(--theme-bg-column);
  border: 1px solid var(--theme-border);
  border-radius: 10px;
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  max-height: 100%;
}
.column-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: grab;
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
</style>
