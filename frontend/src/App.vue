<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useEventListener } from "./composables/useEvent";
import BoardView from "./components/BoardView.vue";
import ViewRenderer from "./components/ViewRenderer.vue";
import { toggleDslClause, type ViewDef } from "./utils/viewDsl";
import ProjectSidebar from "./components/ProjectSidebar.vue";
import PromptModal from "./components/PromptModal.vue";
import SettingsView from "./components/SettingsView.vue";
import TaskModal from "./components/TaskModal.vue";
import TopBar from "./components/TopBar.vue";
import ViewModal from "./components/ViewModal.vue";
import { t } from "./stores/i18n";
import { useVaultStore, type Task } from "./stores/vault";
import { useViewsStore } from "./stores/views";

const store = useVaultStore();
const viewsStore = useViewsStore();
const route = useRoute();
const router = useRouter();
const filterText = ref("");
const isCreatingTask = ref(false);
const showSettings = ref(false);
const showShortcuts = ref(false);
const sidebarOpen = ref(true);
const selectedViewTask = ref<Task | null>(null);
const viewModal = ref<{ mode: "create" | "edit"; view?: ViewDef } | null>(null);
const topBarRef = ref<InstanceType<typeof TopBar> | null>(null);
const boardViewRef = ref<InstanceType<typeof BoardView> | null>(null);
const activeViewId = ref(typeof route.query.view === "string" ? route.query.view : "kanban");
if (typeof route.query.q === "string") filterText.value = route.query.q;
const activeView = computed(() => viewsStore.allViews.find((v) => v.id === activeViewId.value) ?? viewsStore.allViews[0]);
const effectiveView = computed(() => ({
  ...activeView.value,
  filter: filterText.value || undefined,
}));

function syncUrlQuery() {
  const query: Record<string, string> = {};
  if (activeViewId.value !== "kanban") query.view = activeViewId.value;
  if (filterText.value.trim()) query.q = filterText.value.trim();
  router.replace({ query });
}

function handleToggleFilter(token: string) {
  if (activeViewId.value === "kanban") {
    boardViewRef.value?.toggleFilter(token);
    return;
  }
  filterText.value = toggleDslClause(filterText.value, token);
}

function selectView(id: string) {
  activeViewId.value = id;
  const v = viewsStore.allViews.find((x) => x.id === id);
  filterText.value = id === "kanban" ? "" : (v?.filter ?? "");
  syncUrlQuery();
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

const selectedViewTaskBuckets = computed(() => {
  if (!selectedViewTask.value) return ["todo", "doing", "done"];
  return (
    store.projects.find((p) => p.id === selectedViewTask.value!.project_id)?.buckets ??
    activeProject.value?.buckets ?? ["todo", "doing", "done"]
  );
});

async function handleSaveViewTask(updates: Partial<Task>) {
  if (!selectedViewTask.value) return;
  const { project_id, id } = selectedViewTask.value;
  const updated = await store.updateTask(project_id, id, updates);
  if (selectedViewTask.value?.id === id && selectedViewTask.value?.project_id === project_id) {
    selectedViewTask.value = updated;
  }
}

async function handleDeleteViewTask() {
  if (!selectedViewTask.value) return;
  const { project_id, id } = selectedViewTask.value;
  await store.deleteTask(project_id, id);
  selectedViewTask.value = null;
}

let viewQueryTimer: ReturnType<typeof setTimeout> | null = null;

function refreshActiveDslView(immediate = false) {
  if (activeViewId.value === "kanban") return;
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

watch(filterText, () => {
  syncUrlQuery();
  refreshActiveDslView();
});

watch(
  () => [activeViewId.value, store.activeProjectId] as const,
  () => {
    refreshActiveDslView(true);
  },
);
const projectPrompt = ref<{
  mode: "create" | "rename";
  projectId?: string;
  initial?: string;
} | null>(null);

const activeProject = computed(() => store.projects.find((p) => p.id === store.activeProjectId) ?? null);

watch(
  activeProject,
  (proj) => {
    const clean = proj?.title.replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").trim();
    document.title = clean ? `${clean} - Tasks` : "Tasks";
  },
  { immediate: true }
);

onMounted(async () => {
  await router.isReady();
  const paramId = route.params.projectId as string | undefined;
  await store.loadProjects(paramId);
  if (activeViewId.value !== "kanban") refreshActiveDslView(true);
  if (store.activeProjectId && store.activeProjectId !== paramId) {
    router.replace({
      name: "project",
      params: { projectId: store.activeProjectId },
      query: route.query,
    });
  }
});

useEventListener(window, "focus", () => {
  if (store.activeProjectId && !isCreatingTask.value && !showSettings.value && !showShortcuts.value && !projectPrompt.value && !selectedViewTask.value && !viewModal.value) {
    store.selectProject(store.activeProjectId);
    refreshActiveDslView(true);
  }
});

watch(
  () => route.params.projectId,
  (id) => {
    if (typeof id === "string" && id && id !== store.activeProjectId) {
      store.selectProject(id);
    }
  }
);

function openProject(projectId: string) {
  showSettings.value = false;
  router.push({ name: "project", params: { projectId } });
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
      :active-view-id="activeViewId"
      :views="viewsStore.allViews"
      :can-edit-active-view="viewsStore.isCustomView(activeViewId)"
      @select-view="selectView"
      @create-view="viewModal = { mode: 'create' }"
      @edit-view="viewModal = { mode: 'edit', view: activeView }"
      :project-title="activeProject?.title ?? 'Create or select a project'"
      :has-project="!!activeProject"
      @toggle-sidebar="sidebarOpen = !sidebarOpen"
      @toggle-filter="handleToggleFilter"
      @add-task="isCreatingTask = true"
      @open-shortcuts="showShortcuts = true"
    />

    <div class="main-body">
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
          <button type="button" class="btn-secondary retry-btn" @click="store.loadProjects(route.params.projectId as string | undefined)">
            {{ t.retry }}
          </button>
        </div>
        <SettingsView v-if="showSettings" @close="showSettings = false" />
        <ViewRenderer
          v-else-if="activeViewId !== 'kanban'"
          :view="effectiveView"
          :tasks="store.allTasks"
          :project-buckets="activeProject?.buckets ?? ['todo', 'doing', 'done']"
          @open-task="(t) => (selectedViewTask = t)"
          @drop-task="(t, patch) => store.updateTask(t.project_id, t.id, patch)"
        />
        <BoardView
          v-else-if="activeProject"
          ref="boardViewRef"
          v-model:filter-text="filterText"
          v-model:is-creating-task="isCreatingTask"
          v-model:show-shortcuts="showShortcuts"
          :project="activeProject"
          @focus-search="topBarRef?.focusSearch()"
          @close-app-modals="
            showSettings = false;
            projectPrompt = null;
          "
        />
      </main>
    </div>

    <TaskModal
      v-if="selectedViewTask"
      :task="selectedViewTask"
      :buckets="selectedViewTaskBuckets"
      @close="selectedViewTask = null"
      @save="handleSaveViewTask"
      @delete="handleDeleteViewTask"
    />

    <ViewModal
      v-if="viewModal"
      :view="viewModal.mode === 'edit' ? viewModal.view : null"
      @close="viewModal = null"
      @save="handleSaveCustomView"
      @delete="handleDeleteCustomView"
    />

    <PromptModal
      v-if="projectPrompt"
      :title="projectPrompt.mode === 'create' ? 'New Project' : 'Rename Project'"
      :initial-value="projectPrompt.initial"
      placeholder="Project name..."
      @close="projectPrompt = null"
      @submit="handleProjectPrompt"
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
  background: var(--theme-bg-column);
  color: var(--theme-text-main);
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
