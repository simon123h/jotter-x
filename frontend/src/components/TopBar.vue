<script setup lang="ts">
import { ref } from "vue";
import { HelpCircle, Menu, Pencil, Plus, Search } from "lucide-vue-next";
import { t } from "../stores/i18n";
import { hasDslClause, type ViewDef } from "../utils/viewDsl";

const props = defineProps<{
  projectTitle: string;
  hasProject: boolean;
  filterText: string;
  activeViewId: string;
  views: ViewDef[];
  canEditActiveView?: boolean;
}>();

function isPillActive(token: string): boolean {
  if (props.activeViewId === "kanban") {
    return props.filterText.split(/\s+/).includes(token);
  }
  return hasDslClause(props.filterText, token);
}

const emit = defineEmits<{
  (e: "toggle-sidebar"): void;
  (e: "update:filterText", value: string): void;
  (e: "toggle-filter", token: string): void;
  (e: "add-task"): void;
  (e: "open-shortcuts"): void;
  (e: "select-view", id: string): void;
  (e: "create-view"): void;
  (e: "edit-view"): void;
}>();

const searchInputRef = ref<HTMLInputElement | null>(null);
defineExpose({ focusSearch: () => searchInputRef.value?.focus() });
</script>

<template>
  <header class="topbar">
    <div class="topbar-left">
      <button class="menu-btn" title="Toggle sidebar" @click="emit('toggle-sidebar')">
        <Menu :size="18" />
      </button>
      <h2>{{ projectTitle }}</h2>
      <div class="search-box">
        <Search :size="15" class="search-icon" />
        <input
          ref="searchInputRef"
          :value="filterText"
          type="search"
          :placeholder="t.filterPlaceholder"
          @input="emit('update:filterText', ($event.target as HTMLInputElement).value)"
        />
      </div>
    </div>
    <div class="view-pills">
      <button
        v-for="v in views"
        :key="v.id"
        class="view-pill"
        :class="{ active: activeViewId === v.id }"
        @click="emit('select-view', v.id)"
      >
        {{ v.name }}
      </button>
      <button
        v-if="canEditActiveView"
        type="button"
        class="view-pill icon-pill"
        title="Edit custom view"
        @click="emit('edit-view')"
      >
        <Pencil :size="12" />
      </button>
      <button
        type="button"
        class="view-pill icon-pill"
        title="New custom view"
        @click="emit('create-view')"
      >
        <Plus :size="13" />
      </button>
    </div>
    <div v-if="hasProject" class="topbar-right">
      <button
        type="button"
        class="filter-pill"
        :class="{ active: isPillActive('plan:1d') }"
        @click="emit('toggle-filter', 'plan:1d')"
      >
        {{ t.planToday }}
      </button>
      <button
        type="button"
        class="filter-pill"
        :class="{ active: isPillActive('due:7d') }"
        @click="emit('toggle-filter', 'due:7d')"
      >
        {{ t.dueToday }}
      </button>
      <button
        type="button"
        class="filter-pill"
        :class="{ active: isPillActive('!important') }"
        @click="emit('toggle-filter', '!important')"
      >
        {{ t.important }}
      </button>
      <button
        type="button"
        class="filter-pill"
        :class="{ active: isPillActive('recent:7d') }"
        @click="emit('toggle-filter', 'recent:7d')"
      >
        {{ t.recent7d }}
      </button>
      <button
        type="button"
        class="filter-pill"
        :class="{ active: isPillActive('review:7d') }"
        @click="emit('toggle-filter', 'review:7d')"
      >
        {{ t.review7d }}
      </button>
      <button class="add-task-btn" title="Add task (q)" @click="emit('add-task')"><Plus :size="16" /> {{ t.addTask }}</button>
      <button type="button" class="menu-btn" title="Keyboard shortcuts (?)" @click="emit('open-shortcuts')">
        <HelpCircle :size="17" />
      </button>
    </div>
  </header>
</template>

<style scoped>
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
.topbar h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 600;
  min-width: 206px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
  width: 380px;
  padding: 0.4rem 0.6rem 0.4rem 2rem;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-card);
  color: var(--theme-text-input);
  border-radius: 6px;
  font-size: 0.85rem;
}
.topbar-right {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.filter-pill {
  background: var(--theme-bg-column);
  color: var(--theme-text-muted);
  border: 1px solid var(--theme-border);
  border-radius: 999px;
  padding: 0.35rem 0.7rem;
  font-size: 0.8rem;
  cursor: pointer;
}
.filter-pill:hover {
  color: var(--theme-text-main);
  background: var(--theme-bg-card);
}
.filter-pill.active {
  background: var(--theme-primary);
  border-color: var(--theme-primary);
  color: #fff;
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
.view-pills {
  display: flex;
  gap: 4px;
  overflow-x: auto;
}
.view-pill {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--theme-text-muted);
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.view-pill:hover {
  color: var(--theme-text-main);
  background: var(--theme-bg-card);
}
.view-pill.active {
  background: var(--theme-bg-column);
  color: var(--theme-text-main);
  border-color: var(--theme-border);
}
.view-pill.icon-pill {
  display: inline-flex;
  align-items: center;
  padding: 4px 6px;
}
</style>
