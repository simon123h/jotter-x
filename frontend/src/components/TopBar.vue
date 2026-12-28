<script setup lang="ts">
import { computed, ref } from "vue";
import { BookmarkPlus, HelpCircle, Menu, Pencil, Plus, RotateCcw, Search } from "@lucide/vue";
import { t } from "../stores/i18n";
import { hasDslClause, type ViewDef } from "../utils/viewDsl";

const props = defineProps<{
  projectTitle: string;
  hasProject: boolean;
  filterText: string;
  filterError?: string | null;
  activeViewId: string;
  views: ViewDef[];
  canEditActiveView?: boolean;
  includeDone?: boolean;
  includeArchive?: boolean;
  hasBaseDoneHide?: boolean;
  hasBaseArchiveHide?: boolean;
}>();

const doneHidden = computed(() => !!props.hasBaseDoneHide && !props.includeDone);
const archiveHidden = computed(() => !!props.hasBaseArchiveHide && !props.includeArchive);

const HORIZON_RE = /\(\s*planned\s*==\s*null\s+or\s+planned\s*<=\s*\+(\d+)d\s*\)/i;

const horizonDays = computed(() => {
  const m = props.filterText.match(HORIZON_RE);
  return m ? Number(m[1]) : 0;
});

function setHorizonDays(raw: string) {
  const n = Math.max(0, Math.floor(Number(raw) || 0));
  const without = props.filterText
    .replace(HORIZON_RE, "")
    .replace(/\band\s+and\b/gi, "and")
    .replace(/^\s*and\s+|\s+and\s*$/gi, "")
    .trim();
  if (n <= 0) {
    emit("update:filterText", without);
    return;
  }
  const clause = `(planned == null or planned <= +${n}d)`;
  emit("update:filterText", without ? `${without} and ${clause}` : clause);
}

function isPillActive(token: string): boolean {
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
  (e: "save-as-view"): void;
  (e: "reset-filter"): void;
  (e: "edit-view"): void;
}>();

const searchInputRef = ref<HTMLInputElement | null>(null);
defineExpose({ focusSearch: () => searchInputRef.value?.focus() });
</script>

<template>
  <header class="topbar">
    <div class="topbar-row">
      <button class="menu-btn" :title="t.toggleSidebar" @click="emit('toggle-sidebar')">
        <Menu :size="18" />
      </button>
      <h2>{{ projectTitle }}</h2>
      <div class="search-box" :class="{ invalid: !!filterError }">
        <Search :size="15" class="search-icon" />
        <input
          ref="searchInputRef"
          :value="filterText"
          type="search"
          :placeholder="t.filterPlaceholder"
          :title="filterError ?? undefined"
          @input="emit('update:filterText', ($event.target as HTMLInputElement).value)"
        />
        <span v-if="filterError" class="filter-error" role="alert">{{ filterError }}</span>
      </div>
      <button
        v-if="filterText.trim() || includeDone || includeArchive"
        type="button"
        class="menu-btn"
        :title="t.resetFilter"
        @click="emit('reset-filter')"
      >
        <RotateCcw :size="15" />
      </button>
      <button
        v-if="filterText.trim() || includeDone || includeArchive"
        type="button"
        class="menu-btn"
        :title="t.saveAsCustomView"
        @click="emit('save-as-view')"
      >
        <BookmarkPlus :size="16" />
      </button>
      <div v-if="hasProject" class="topbar-actions">
        <button class="add-task-btn" title="Add task (q)" @click="emit('add-task')"><Plus :size="16" /> {{ t.addTask }}</button>
        <button type="button" class="menu-btn" :title="`${t.keyboardShortcuts} (?)`" @click="emit('open-shortcuts')">
          <HelpCircle :size="17" />
        </button>
      </div>
    </div>
    <div class="topbar-subrow">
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
          :title="t.editCustomView"
          @click="emit('edit-view')"
        >
          <Pencil :size="12" />
        </button>
        <button
          type="button"
          class="view-pill icon-pill"
          :title="t.newCustomView"
          @click="emit('create-view')"
        >
          <Plus :size="13" />
        </button>
      </div>
      <div v-if="hasProject" class="filter-pills">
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
          v-if="hasBaseDoneHide"
          type="button"
          class="filter-pill"
          :class="{ active: doneHidden }"
          @click="emit('toggle-filter', 'status != done')"
        >
          {{ doneHidden ? t.showDone : t.hideDone }}
        </button>
        <button
          v-if="hasBaseArchiveHide"
          type="button"
          class="filter-pill"
          :class="{ active: archiveHidden }"
          @click="emit('toggle-filter', 'status != archive')"
        >
          {{ archiveHidden ? t.showArchive : t.hideArchive }}
        </button>
        <label class="filter-pill horizon-pill" :class="{ active: horizonDays > 0 }" :title="t.horizonTitle">
          <span>{{ t.horizonLabel }}</span>
          <input
            type="number"
            min="0"
            :value="horizonDays || ''"
            placeholder="∞"
            @input="setHorizonDays(($event.target as HTMLInputElement).value)"
          />
          <span>d</span>
        </label>
      </div>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  display: flex;
  flex-direction: column;
  padding: 0.65rem 1.25rem;
  border-bottom: 1px solid var(--theme-border);
  gap: 0.5rem;
}
.topbar-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}
.topbar-subrow {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.topbar-actions,
.filter-pills,
.view-pills {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
}
.view-pills {
  gap: 0.35rem;
  flex-wrap: wrap;
}
.view-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  background: transparent;
  color: var(--theme-text-muted);
  border: 1px solid var(--theme-border);
  border-radius: 6px;
  padding: 0.3rem 0.65rem;
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
}
.view-pill:hover {
  color: var(--theme-text-main);
  background: var(--theme-bg-column);
}
.view-pill.active {
  background: var(--theme-primary);
  border-color: var(--theme-primary);
  color: #fff;
}
.view-pill.icon-pill {
  padding: 0.3rem 0.45rem;
}
.menu-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--theme-text-muted);
  padding: 0.25rem;
  border-radius: 6px;
  display: inline-flex;
  flex-shrink: 0;
}
.menu-btn:hover {
  background: var(--theme-bg-column);
}
.topbar h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 600;
  max-width: 220px;
  flex-shrink: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.search-box {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 260px;
}
.search-icon {
  position: absolute;
  left: 0.6rem;
  color: var(--theme-text-muted);
  pointer-events: none;
}
.search-box input {
  width: 100%;
  padding: 0.45rem 0.7rem 0.45rem 2rem;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-card);
  color: var(--theme-text-input);
  border-radius: 6px;
  font-size: 0.85rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.search-box.invalid input {
  border-color: #ef4444;
}
.filter-error {
  position: absolute;
  right: 0.6rem;
  font-size: 0.72rem;
  color: #ef4444;
  background: var(--theme-bg-card);
  padding: 0.05rem 0.35rem;
  border-radius: 4px;
  pointer-events: none;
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
.horizon-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  cursor: text;
}
.horizon-pill input {
  width: 36px;
  padding: 0 0.15rem;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 0.8rem;
  text-align: center;
  outline: none;
}
.horizon-pill input::placeholder {
  color: inherit;
  opacity: 0.7;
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
@media (max-width: 900px) {
  .topbar {
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.65rem 0.75rem;
  }
  .topbar h2 {
    min-width: 0;
  }
  .search-box {
    flex: 1 1 200px;
  }
  .search-box input {
    width: 100%;
  }
  .filter-pills {
    flex-wrap: wrap;
  }
}
@media (max-width: 640px) {
  .topbar {
    padding: 0.5rem 0.65rem;
  }
  .topbar h2 {
    font-size: 1.05rem;
  }
  .search-box {
    flex: 1 1 100%;
  }
  .filter-pill {
    padding: 0.25rem 0.55rem;
    font-size: 0.75rem;
  }
}
</style>
