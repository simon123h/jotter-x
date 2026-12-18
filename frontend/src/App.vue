<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useEventListener } from "@vueuse/core";
import BoardView from "./components/BoardView.vue";
import ViewRenderer from "./components/ViewRenderer.vue";
import { BUILT_IN_VIEWS } from "./utils/viewDsl";
import ProjectSidebar from "./components/ProjectSidebar.vue";
import PromptModal from "./components/PromptModal.vue";
import SettingsView from "./components/SettingsView.vue";
import TopBar from "./components/TopBar.vue";
import { useVaultStore } from "./stores/vault";

const store = useVaultStore();
const route = useRoute();
const router = useRouter();
const filterText = ref("");
const isCreatingTask = ref(false);
const showSettings = ref(false);
const showShortcuts = ref(false);
const sidebarOpen = ref(true);
const topBarRef = ref<InstanceType<typeof TopBar> | null>(null);
const boardViewRef = ref<InstanceType<typeof BoardView> | null>(null);
const activeViewId = ref("kanban");
const activeView = computed(() => BUILT_IN_VIEWS.find((v) => v.id === activeViewId.value) ?? BUILT_IN_VIEWS[0]);

function selectView(id: string) {
  activeViewId.value = id;
}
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
  if (store.activeProjectId && store.activeProjectId !== paramId) {
    router.replace({
      name: "project",
      params: { projectId: store.activeProjectId },
    });
  }
});

useEventListener(window, "focus", () => {
  if (store.activeProjectId && !isCreatingTask.value && !showSettings.value && !showShortcuts.value && !projectPrompt.value) {
    store.selectProject(store.activeProjectId);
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
      :project-title="activeProject?.title ?? 'Create or select a project'"
      :has-project="!!activeProject"
      @toggle-sidebar="sidebarOpen = !sidebarOpen"
      @toggle-filter="boardViewRef?.toggleFilter($event)"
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
        <div v-if="!showSettings" class="view-switcher">
          <button
            v-for="v in BUILT_IN_VIEWS"
            :key="v.id"
            class="view-tab"
            :class="{ active: activeViewId === v.id }"
            @click="selectView(v.id)"
          >
            {{ v.name }}
          </button>
        </div>
        <SettingsView v-if="showSettings" @close="showSettings = false" />
        <ViewRenderer
          v-else-if="activeViewId !== 'kanban'"
          :view="activeView"
          :tasks="store.tasks"
          :project-buckets="activeProject?.buckets ?? ['todo', 'doing', 'done']"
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
.view-switcher {
  display: flex;
  gap: 4px;
  padding: 6px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-surface);
}
.view-tab {
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  cursor: pointer;
}
.view-tab.active {
  background: var(--bg-active);
  color: var(--text);
  border-color: var(--border);
}
</style>

<style>
html,
body {
  margin: 0;
  padding: 0;
}
.view-switcher {
  display: flex;
  gap: 4px;
  padding: 6px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-surface);
}
.view-tab {
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  cursor: pointer;
}
.view-tab.active {
  background: var(--bg-active);
  color: var(--text);
  border-color: var(--border);
}
</style>
