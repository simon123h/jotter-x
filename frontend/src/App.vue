<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useEventListener } from "./composables/useEvent";
import { useProjectRoute } from "./router";
import ProjectSidebar from "./components/ProjectSidebar.vue";
import PromptModal from "./components/PromptModal.vue";
import SettingsView from "./components/SettingsView.vue";
import TopBar from "./components/TopBar.vue";
import ViewModal from "./components/ViewModal.vue";
import ViewRenderer from "./components/ViewRenderer.vue";
import { t } from "./stores/i18n";
import { useVaultStore } from "./stores/vault";
import { useViewsStore } from "./stores/views";
import { combineFilters, type ViewDef } from "./utils/viewDsl";

const store = useVaultStore();
const viewsStore = useViewsStore();
const route = useProjectRoute();
const initialParams = new URLSearchParams(window.location.search);
const filterText = ref(initialParams.get("q") ?? "");
const includeDone = ref(false);
const includeArchive = ref(false);
const isCreatingTask = ref(false);
const showSettings = ref(false);
const showShortcuts = ref(false);
const sidebarOpen = ref(window.innerWidth > 640);
const viewModal = ref<{ mode: "create" | "edit"; view?: ViewDef } | null>(null);
const topBarRef = ref<InstanceType<typeof TopBar> | null>(null);
const viewRendererRef = ref<InstanceType<typeof ViewRenderer> | null>(null);
const activeViewId = ref(initialParams.get("view") || "kanban");
const activeView = computed(
  () => viewsStore.allViews.find((v) => v.id === activeViewId.value) ?? viewsStore.allViews[0]
);
const effectiveView = computed(() => ({
  ...activeView.value,
  filter: combineFilters(activeView.value.filter, filterText.value, {
    includeDone: includeDone.value,
    includeArchive: includeArchive.value,
  }),
}));

const projectPrompt = ref<{
  mode: "create" | "rename";
  projectId?: string;
  initial?: string;
} | null>(null);

const activeProject = computed(
  () => store.projects.find((p) => p.id === store.activeProjectId) ?? null
);

function syncUrlQuery() {
  const params = new URLSearchParams();
  if (activeViewId.value !== "kanban") params.set("view", activeViewId.value);
  if (filterText.value.trim()) params.set("q", filterText.value.trim());
  const qs = params.toString();
  const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  if (`${window.location.pathname}${window.location.search}` !== next) {
    window.history.replaceState(null, "", next);
  }
}

function handleToggleFilter(token: string) {
  if (token === "status != done") {
    includeDone.value = !includeDone.value;
    refreshActiveDslView(true);
    return;
  }
  if (token === "status != archive") {
    includeArchive.value = !includeArchive.value;
    refreshActiveDslView(true);
    return;
  }
  viewRendererRef.value?.toggleFilter(token);
}

function selectView(id: string) {
  activeViewId.value = id;
  filterText.value = "";
  includeDone.value = false;
  includeArchive.value = false;
  syncUrlQuery();
}

function openSaveAsView() {
  viewModal.value = {
    mode: "create",
    view: {
      ...effectiveView.value,
      id: "",
      name: `${activeView.value.name} (Copy)`,
    },
  };
}

function resetSearch() {
  filterText.value = "";
  includeDone.value = false;
  includeArchive.value = false;
  syncUrlQuery();
  refreshActiveDslView(true);
}

function handleSaveCustomView(payload: Omit<ViewDef, "id"> & { id?: string }) {
  const saved = viewsStore.saveView(payload);
  viewModal.value = null;
  selectView(saved.id);
}

function handleDeleteCustomView(id: string) {
  viewsStore.deleteView(id);
  viewModal.value = null;
  if (activeViewId.value === id) selectView("kanban");
}

let viewQueryTimer: ReturnType<typeof setTimeout> | null = null;

function refreshActiveDslView(immediate = false) {
  const run = () => {
    store.loadAllTasks({
      filter: effectiveView.value.filter,
      sort: effectiveView.value.sort,
      limit: effectiveView.value.limit,
      activeProjectId: store.activeProjectId,
    });
  };
  if (viewQueryTimer) clearTimeout(viewQueryTimer);
  if (immediate) {
    run();
  } else {
    viewQueryTimer = setTimeout(run, 120);
  }
}

watch(
  activeProject,
  (proj) => {
    const clean = proj?.title.replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").trim();
    document.title = clean ? `${clean} - Tasks` : "Tasks";
  },
  { immediate: true }
);

watch(filterText, () => {
  syncUrlQuery();
  refreshActiveDslView();
});

watch(
  () => [activeViewId.value, store.activeProjectId] as const,
  () => {
    refreshActiveDslView(true);
  }
);

onMounted(async () => {
  const paramId = route.projectId.value;
  await store.loadProjects(paramId);
  if (store.activeProjectId && store.activeProjectId !== paramId) {
    route.replace(store.activeProjectId);
  }
  refreshActiveDslView(true);
});

useEventListener(window, "focus", () => {
  if (
    !isCreatingTask.value &&
    !showSettings.value &&
    !showShortcuts.value &&
    !projectPrompt.value &&
    !viewModal.value
  ) {
    refreshActiveDslView(true);
  }
});

watch(route.projectId, (id) => {
  if (id && id !== store.activeProjectId) {
    store.selectProject(id);
  }
});

function openProject(projectId: string) {
  showSettings.value = false;
  if (window.innerWidth <= 640) sidebarOpen.value = false;
  route.push(projectId);
}

async function handleProjectPrompt(value: string) {
  if (!projectPrompt.value) return;
  if (projectPrompt.value.mode === "create") {
    await store.createProject(value);
  } else if (projectPrompt.value.mode === "rename" && projectPrompt.value.projectId) {
    await store.renameProject(projectPrompt.value.projectId, value);
  }
}
</script>

<template>
  <div class="layout">
    <TopBar
      ref="topBarRef"
      v-model:filter-text="filterText"
      :filter-error="store.filterError"
      :active-view-id="activeViewId"
      :views="viewsStore.allViews"
      :can-edit-active-view="viewsStore.isCustomView(activeViewId)"
      :include-done="includeDone"
      :include-archive="includeArchive"
      :has-base-done-hide="/status\s*!=\s*done/i.test(activeView.filter ?? '')"
      :has-base-archive-hide="/status\s*!=\s*archive/i.test(activeView.filter ?? '')"
      :project-title="activeProject?.title ?? 'Create or select a project'"
      :has-project="!!activeProject"
      @select-view="selectView"
      @create-view="viewModal = { mode: 'create' }"
      @save-as-view="openSaveAsView"
      @reset-filter="resetSearch"
      @edit-view="viewModal = { mode: 'edit', view: activeView }"
      @toggle-sidebar="sidebarOpen = !sidebarOpen"
      @toggle-filter="handleToggleFilter"
      @add-task="isCreatingTask = true"
      @open-shortcuts="showShortcuts = true"
    />

    <div class="main-body">
      <div v-if="sidebarOpen" class="sidebar-backdrop" @click="sidebarOpen = false" />
      <ProjectSidebar
        v-if="sidebarOpen"
        :projects="store.projects"
        :active-project-id="store.activeProjectId"
        @open="openProject"
        @rename="(id, title) => (projectPrompt = { mode: 'rename', projectId: id, initial: title })"
        @reorder="store.reorderProjects($event)"
        @create="projectPrompt = { mode: 'create' }"
        @open-settings="showSettings = true"
      />

      <main class="board-area">
        <div v-if="store.connectionError" class="connection-banner" role="alert">
          <span>{{ t.backendUnreachable }}</span>
          <button
            type="button"
            class="btn-secondary retry-btn"
            @click="store.loadProjects(route.projectId.value)"
          >
            {{ t.retry }}
          </button>
        </div>
        <SettingsView v-if="showSettings" @close="showSettings = false" />
        <ViewRenderer
          v-else-if="activeProject"
          ref="viewRendererRef"
          v-model:filter-text="filterText"
          v-model:is-creating-task="isCreatingTask"
          v-model:show-shortcuts="showShortcuts"
          :view="effectiveView"
          :project="activeProject"
          :tasks="store.allTasks"
          @focus-search="topBarRef?.focusSearch()"
          @close-app-modals="
            showSettings = false;
            projectPrompt = null;
            viewModal = null;
          "
        />
      </main>
    </div>

    <PromptModal
      v-if="projectPrompt"
      :title="projectPrompt.mode === 'create' ? 'New Project' : 'Rename Project'"
      :initial-value="projectPrompt.initial"
      placeholder="Project name..."
      @close="projectPrompt = null"
      @submit="handleProjectPrompt"
    />

    <ViewModal
      v-if="viewModal"
      :view="viewModal.view ?? null"
      @close="viewModal = null"
      @save="handleSaveCustomView"
      @delete="handleDeleteCustomView"
    />
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
  font-family:
    Inter,
    system-ui,
    -apple-system,
    sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  color: var(--theme-text-main);
  background: var(--theme-bg-base);
}
.main-body {
  display: flex;
  flex: 1;
  overflow: hidden;
}
.sidebar-backdrop {
  display: none;
}
@media (max-width: 640px) {
  .sidebar-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 35;
    background: rgba(0, 0, 0, 0.35);
  }
}
.board-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}
.connection-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 0.45rem 1rem;
  font-size: 0.85rem;
  background: #fef2f2;
  color: #dc2626;
  border-bottom: 1px solid #fecaca;
}
.retry-btn {
  padding: 0.2rem 0.6rem;
  font-size: 0.8rem;
  border-radius: 6px;
  border: 1px solid var(--theme-border);
  cursor: pointer;
}
</style>

<style>
html,
body {
  margin: 0;
  padding: 0;
}
</style>
