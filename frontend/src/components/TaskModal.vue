<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Trash2, X } from 'lucide-vue-next'
import type { Task } from '../stores/vault'

const props = defineProps<{
  task: Task | null
  buckets: string[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'save', updates: Partial<Task>): void
  (e: 'delete'): void
}>()

const COLORS = [
  { id: '', label: 'None', hex: 'transparent' },
  { id: 'red', label: 'Red', hex: '#ef4444' },
  { id: 'orange', label: 'Orange', hex: '#f97316' },
  { id: 'yellow', label: 'Yellow', hex: '#eab308' },
  { id: 'green', label: 'Green', hex: '#22c55e' },
  { id: 'blue', label: 'Blue', hex: '#3b82f6' },
  { id: 'purple', label: 'Purple', hex: '#a855f7' },
  { id: 'pink', label: 'Pink', hex: '#ec4899' },
]

const titleInputRef = ref<HTMLInputElement | null>(null)
const title = ref(props.task?.title ?? '')
const status = ref(props.task?.status ?? props.buckets[0] ?? 'todo')
const priority = ref(props.task?.priority ?? 'none')
const color = ref(props.task?.color ?? '')
const dueDate = ref(props.task?.due_date ?? '')
const plannedDate = ref(props.task?.planned_date ?? '')
const tagsText = ref(props.task?.tags.join(', ') ?? '')
const body = ref(props.task?.body ?? '')

onMounted(() => {
  titleInputRef.value?.focus()
})

watch(
  () => props.task,
  (t) => {
    title.value = t?.title ?? ''
    status.value = t?.status ?? props.buckets[0] ?? 'todo'
    priority.value = t?.priority ?? 'none'
    color.value = t?.color ?? ''
    dueDate.value = t?.due_date ?? ''
    plannedDate.value = t?.planned_date ?? ''
    tagsText.value = t?.tags.join(', ') ?? ''
    body.value = t?.body ?? ''
  },
)

const checklistItems = computed(() =>
  body.value
    .split('\n')
    .map((line, idx) => {
      const m = line.match(/^(\s*)- \[([ xX])\] (.*)$/)
      if (!m) return null
      return { idx, checked: m[2].toLowerCase() === 'x', text: m[3] }
    })
    .filter((x): x is { idx: number; checked: boolean; text: string } => x !== null),
)

function toggleChecklist(lineIdx: number) {
  const lines = body.value.split('\n')
  const line = lines[lineIdx]
  if (!line) return
  lines[lineIdx] = line.replace(/^(\s*- )\[([ xX])\]/, (_m, prefix, state) =>
    state.toLowerCase() === 'x' ? `${prefix}[ ]` : `${prefix}[x]`,
  )
  body.value = lines.join('\n')
  emit('save', { body: body.value })
}

function submit() {
  const tags = tagsText.value
    .split(',')
    .map((t) => t.trim().replace(/^#/, '').toLowerCase())
    .filter(Boolean)
  emit('save', {
    title: title.value.trim() || 'Untitled Task',
    status: status.value,
    priority: priority.value,
    color: color.value || null,
    due_date: dueDate.value || null,
    planned_date: plannedDate.value || null,
    tags,
    body: body.value,
  })
  emit('close')
}
</script>

<template>
  <div class="backdrop" @click.self="emit('close')">
    <div class="modal" @keydown.ctrl.enter="submit" @keydown.meta.enter="submit">
      <header class="modal-header">
        <input ref="titleInputRef" v-model="title" class="title-input" placeholder="Task title" />
        <button class="icon-btn" title="Close" @click="emit('close')">
          <X :size="18" />
        </button>
      </header>

      <div v-if="checklistItems.length" class="checklist-preview">
        <div class="section-label">Checklist</div>
        <label v-for="item in checklistItems" :key="item.idx" class="check-row">
          <input
            type="checkbox"
            :checked="item.checked"
            @change="toggleChecklist(item.idx)"
          />
          <span :class="{ done: item.checked }">{{ item.text }}</span>
        </label>
      </div>

      <label class="full">
        Notes (Markdown)
        <textarea v-model="body" rows="8" placeholder="Write notes or - [ ] checklist items..." />
      </label>

      <div class="fields">
        <label>
          Bucket
          <select v-model="status">
            <option v-for="b in buckets" :key="b" :value="b">{{ b }}</option>
          </select>
        </label>
        <label>
          Priority
          <select v-model="priority">
            <option value="none">none</option>
            <option value="low">low</option>
            <option value="medium">medium</option>
            <option value="high">high</option>
            <option value="urgent">urgent</option>
          </select>
        </label>
        <label>
          Due date
          <input v-model="dueDate" type="date" />
        </label>
        <label>
          Planned
          <input v-model="plannedDate" type="text" placeholder="YYYY-MM-DD or YYYY-Www" />
        </label>
      </div>

      <label class="full">
        Color
        <div class="color-row">
          <button
            v-for="c in COLORS"
            :key="c.id || 'none'"
            type="button"
            class="color-dot"
            :class="{ active: color === c.id, none: !c.id }"
            :style="c.id ? { background: c.hex } : undefined"
            :title="c.label"
            @click="color = c.id"
          />
        </div>
      </label>

      <label class="full">
        Tags (comma separated)
        <input v-model="tagsText" type="text" placeholder="ops, urgent" />
      </label>

      <footer class="modal-footer">
        <button v-if="task" class="btn-danger" @click="emit('delete')">
          <Trash2 :size="15" /> Delete
        </button>
        <span v-else />
        <div class="actions">
          <button class="btn-secondary" @click="emit('close')">Cancel</button>
          <button class="btn-primary" @click="submit">Save</button>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 50;
}
.modal {
  background: var(--theme-bg-card);
  color: var(--theme-text-main);
  border: 1px solid var(--theme-border);
  width: min(620px, 94vw);
  max-height: 90vh;
  overflow-y: auto;
  border-radius: 12px;
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  box-shadow: 0 20px 40px rgba(15, 23, 42, 0.25);
}
.modal-header {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
.title-input {
  flex: 1;
  font-size: 1.15rem;
  font-weight: 600;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-base);
  color: var(--theme-text-input);
  border-radius: 6px;
  padding: 0.45rem 0.6rem;
}
.icon-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--theme-text-muted);
  padding: 0.25rem;
}
.fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 0.6rem;
}
label {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.8rem;
  color: var(--theme-text-muted);
  font-weight: 500;
}
input,
select,
textarea {
  font-family: inherit;
  font-size: 0.88rem;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-base);
  color: var(--theme-text-input);
  border-radius: 6px;
  padding: 0.4rem 0.55rem;
}
textarea {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  resize: vertical;
}
.checklist-preview {
  background: var(--theme-bg-column);
  border: 1px solid var(--theme-border);
  border-radius: 8px;
  padding: 0.6rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.section-label {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--theme-text-muted);
  text-transform: uppercase;
}
.check-row {
  flex-direction: row;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.88rem;
  color: var(--theme-text-main);
  cursor: pointer;
}
.check-row .done {
  text-decoration: line-through;
  color: var(--theme-text-muted);
}
.modal-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 0.4rem;
}
.actions {
  display: flex;
  gap: 0.5rem;
}
button {
  border-radius: 6px;
  padding: 0.45rem 0.85rem;
  font-size: 0.88rem;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid transparent;
}
.btn-primary {
  background: var(--theme-primary);
  color: #fff;
}
.btn-secondary {
  background: var(--theme-bg-column);
  color: var(--theme-text-main);
  border-color: var(--theme-border);
}
.btn-danger {
  background: #fef2f2;
  color: #dc2626;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}
.color-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0;
}
.color-dot {
  width: 20px;
  height: 20px;
  padding: 0;
  border-radius: 999px;
  border: 2px solid transparent;
  cursor: pointer;
}
.color-dot.none {
  background: #f1f5f9;
  border-color: #cbd5e1;
}
.color-dot.active {
  box-shadow: 0 0 0 2px #fff, 0 0 0 4px #4f46e5;
}
</style>
