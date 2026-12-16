<script setup lang="ts">
import { computed } from 'vue'
import { Calendar, Check, CheckSquare } from 'lucide-vue-next'
import type { Task } from '../stores/vault'

const props = defineProps<{ task: Task; isGhost?: boolean }>()
const emit = defineEmits<{
  (e: 'open', task: Task): void
  (e: 'dragstart', task: Task): void
  (e: 'dragenter', task: Task): void
  (e: 'dragend'): void
  (e: 'drop-on', task: Task): void
  (e: 'toggle-done', task: Task): void
  (e: 'filter', token: string): void
}>()

const checklistStats = computed(() => {
  const lines = props.task.body.split('\n')
  let total = 0
  let done = 0
  for (const line of lines) {
    if (/^\s*- \[[ xX]\] /.test(line)) {
      total++
      if (/^\s*- \[[xX]\] /.test(line)) done++
    }
  }
  return total > 0 ? { done, total } : null
})
</script>

<template>
  <article
    class="card"
    :class="[task.color ? `color-${task.color}` : '', { ghost: isGhost }]"
    :draggable="!isGhost"
    @dragstart="emit('dragstart', task)"
    @dragenter.prevent="emit('dragenter', task)"
    @dragend="emit('dragend')"
    @dragover.prevent
    @drop.stop="emit('drop-on', task)"
    @click="emit('open', task)"
  >
    <div class="card-header">
      <button
        type="button"
        class="done-circle"
        :class="[task.priority, { checked: task.status === 'done' }]"
        :title="task.status === 'done' ? 'Mark undone' : 'Mark done'"
        @click.stop="emit('toggle-done', task)"
      >
        <Check v-if="task.status === 'done'" :size="11" />
      </button>
      <span class="card-title" :class="{ done: task.status === 'done' }">{{ task.title }}</span>
    </div>

    <div v-if="task.due_date || checklistStats || task.tags.length" class="card-meta">
      <span v-if="task.due_date" class="meta-pill">
        <Calendar :size="12" /> {{ task.due_date }}
      </span>
      <span v-if="checklistStats" class="meta-pill">
        <CheckSquare :size="12" /> {{ checklistStats.done }}/{{ checklistStats.total }}
      </span>
      <span
        v-for="tag in task.tags"
        :key="tag"
        class="tag"
        title="Filter by tag"
        @click.stop="emit('filter', `#${tag}`)"
      >
        #{{ tag }}
      </span>
    </div>
  </article>
</template>

<style scoped>
.card {
  background: var(--theme-bg-card);
  border: 1px solid var(--theme-border);
  border-radius: 8px;
  padding: 0.7rem 0.8rem;
  cursor: pointer;
  transition: box-shadow 0.15s, border-color 0.15s;
}
.card:hover {
  border-color: #cbd5e1;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.06);
}
.card.ghost {
  opacity: 0.5;
  pointer-events: none;
}
.card.color-red {
  background: color-mix(in srgb, #ef4444 12%, var(--theme-bg-card));
  border-color: color-mix(in srgb, #ef4444 35%, var(--theme-border));
}
.card.color-orange {
  background: color-mix(in srgb, #f97316 12%, var(--theme-bg-card));
  border-color: color-mix(in srgb, #f97316 35%, var(--theme-border));
}
.card.color-yellow {
  background: color-mix(in srgb, #eab308 12%, var(--theme-bg-card));
  border-color: color-mix(in srgb, #eab308 35%, var(--theme-border));
}
.card.color-green {
  background: color-mix(in srgb, #22c55e 12%, var(--theme-bg-card));
  border-color: color-mix(in srgb, #22c55e 35%, var(--theme-border));
}
.card.color-blue {
  background: color-mix(in srgb, #3b82f6 12%, var(--theme-bg-card));
  border-color: color-mix(in srgb, #3b82f6 35%, var(--theme-border));
}
.card.color-purple {
  background: color-mix(in srgb, #a855f7 12%, var(--theme-bg-card));
  border-color: color-mix(in srgb, #a855f7 35%, var(--theme-border));
}
.card.color-pink {
  background: color-mix(in srgb, #ec4899 12%, var(--theme-bg-card));
  border-color: color-mix(in srgb, #ec4899 35%, var(--theme-border));
}
.card-header {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}
.done-circle {
  width: 17px;
  height: 17px;
  margin-top: 2px;
  padding: 0;
  border-radius: 999px;
  border: 2px solid var(--theme-border);
  background: transparent;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
}
.done-circle.urgent { border-color: #ef4444; }
.done-circle.high { border-color: #f97316; }
.done-circle.medium { border-color: #eab308; }
.done-circle.low { border-color: #3b82f6; }
.done-circle.checked {
  background: var(--theme-primary);
  border-color: var(--theme-primary);
}
.card-title {
  font-size: 0.92rem;
  font-weight: 500;
  color: var(--theme-text-card);
  line-height: 1.35;
}
.card-title.done {
  text-decoration: line-through;
  color: var(--theme-text-muted);
}
.priority {
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: uppercase;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
  flex-shrink: 0;
}
.priority.urgent { background: #fee2e2; color: #b91c1c; }
.priority.high { background: #ffedd5; color: #c2410c; }
.priority.medium { background: #fef9c3; color: #a16207; }
.priority.low { background: #dbeafe; color: #1d4ed8; }
.card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.5rem;
  align-items: center;
}
.meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.75rem;
  color: #475569;
  background: #f1f5f9;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
}
.tag {
  font-size: 0.75rem;
  color: #6366f1;
  background: #eef2ff;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
}
</style>
