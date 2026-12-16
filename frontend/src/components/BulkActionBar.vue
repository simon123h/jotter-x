<script setup lang="ts">
import { Archive, Check, Tag, Trash2, X } from 'lucide-vue-next'
import type { Project, Task } from '../stores/vault'

defineProps<{
  count: number
  activeProject: Project
  otherProjects: Project[]
}>()

const emit = defineEmits<{
  (e: 'update', updates: Partial<Task>): void
  (e: 'open-color'): void
  (e: 'open-tags'): void
  (e: 'delete'): void
  (e: 'clear'): void
}>()
</script>

<template>
  <div class="bulk-bar">
    <span class="bulk-count">{{ count }} selected</span>
    <span class="bulk-divider" />
    <select
      @change="
        (e) => {
          const v = (e.target as HTMLSelectElement).value
          if (v) emit('update', { status: v })
          ;(e.target as HTMLSelectElement).value = ''
        }
      "
    >
      <option value="">Column...</option>
      <option v-for="b in activeProject.buckets" :key="b" :value="b">{{ b }}</option>
    </select>
    <select
      @change="
        (e) => {
          const v = (e.target as HTMLSelectElement).value
          if (v) emit('update', { project_id: v })
          ;(e.target as HTMLSelectElement).value = ''
        }
      "
    >
      <option value="">Project...</option>
      <option v-for="p in otherProjects" :key="p.id" :value="p.id">{{ p.title }}</option>
    </select>
    <select
      @change="
        (e) => {
          const v = (e.target as HTMLSelectElement).value
          if (v) emit('update', { priority: v })
          ;(e.target as HTMLSelectElement).value = ''
        }
      "
    >
      <option value="">Priority...</option>
      <option value="none">none (0)</option>
      <option value="low">low (1)</option>
      <option value="medium">medium (2)</option>
      <option value="high">high (3)</option>
      <option value="urgent">urgent (4)</option>
    </select>
    <button type="button" class="bulk-btn" title="Set color (c)" @click="emit('open-color')">
      Color <kbd>c</kbd>
    </button>
    <button type="button" class="bulk-btn" title="Edit tags (t)" @click="emit('open-tags')">
      <Tag :size="14" /> Tag <kbd>t</kbd>
    </button>
    <button
      type="button"
      class="bulk-btn primary"
      title="Mark done (Shift+V)"
      @click="emit('update', { status: 'done' })"
    >
      <Check :size="14" /> Done <kbd>⇧V</kbd>
    </button>
    <button
      type="button"
      class="bulk-btn"
      title="Archive (Shift+A)"
      @click="emit('update', { status: 'archive' })"
    >
      <Archive :size="14" /> Archive <kbd>⇧A</kbd>
    </button>
    <button type="button" class="bulk-btn danger" title="Delete (Del)" @click="emit('delete')">
      <Trash2 :size="14" /> Delete <kbd>Del</kbd>
    </button>
    <button type="button" class="bulk-clear" title="Clear selection (Esc)" @click="emit('clear')">
      <X :size="15" />
    </button>
  </div>
</template>

<style scoped>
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
}
.bulk-clear {
  background: transparent;
  border: none;
  color: var(--theme-text-muted);
  cursor: pointer;
  display: inline-flex;
  padding: 0.2rem;
}
kbd {
  font-family: inherit;
  font-size: 0.7rem;
  opacity: 0.7;
  margin-left: 0.1rem;
}
</style>
