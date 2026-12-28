import { reactive, ref } from "vue";

export interface Project {
  id: string;
  title: string;
  buckets: string[];
  position?: number;
}

export interface RepeatRule {
  every: number;
  unit: "day" | "week" | "month" | "year";
  from: "completion" | "due";
  weekdays?: string[];
}

export interface Task {
  id: string;
  project_id: string;
  title: string;
  status: string;
  position: number;
  tags: string[];
  due_date: string | null;
  planned_date: string | null;
  recurrence?: string | null;
  repeat?: RepeatRule | null;
  priority: string;
  color: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  body: string;
  body_hash?: string;
}

export class ConflictError extends Error {
  readonly status = 409;
  readonly currentBodyHash?: string;
  constructor(currentBodyHash?: string) {
    super("Task body was modified externally");
    this.currentBodyHash = currentBodyHash;
  }
}

function createVaultStore() {
  const projects = ref<Project[]>([]);
  const allTasks = ref<Task[]>([]);
  const activeProjectId = ref<string | null>(null);
  const filterError = ref<string | null>(null);
  const connectionError = ref(false);

  // Guards against stale reads overwriting optimistic state: a full task
  // reload (e.g. triggered by window focus, which browsers fire right after a
  // drag & drop) can race with an in-flight PATCH and return the old version.
  let pendingMutations = 0;
  let mutationGen = 0;
  let viewLoadSeq = 0;
  const taskReqSeq = new Map<string, number>();

  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("my-tasks-sync") : null;
  if (channel) {
    channel.onmessage = (event: MessageEvent<{ type: "tasks" | "projects"; projectId?: string }>) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === "projects") {
        void loadProjects(activeProjectId.value ?? undefined);
      } else if (msg.type === "tasks" && (!msg.projectId || msg.projectId === activeProjectId.value)) {
        void loadAllTasks({ activeProjectId: activeProjectId.value });
      }
    };
  }

  function notifyChanged(type: "tasks" | "projects", projectId?: string) {
    channel?.postMessage({ type, projectId });
  }

  async function trackMutation<T>(fn: () => Promise<T>): Promise<T> {
    pendingMutations++;
    mutationGen++;
    try {
      return await fn();
    } finally {
      pendingMutations--;
      mutationGen++;
    }
  }

  async function loadProjects(initialProjectId?: string) {
    try {
      const res = await fetch("/api/projects");
      if (!res.ok) return;
      connectionError.value = false;
      projects.value = await res.json();
      const target = (initialProjectId && projects.value.find((p) => p.id === initialProjectId)?.id) || projects.value[0]?.id;
      if (target) {
        await selectProject(target);
      }
    } catch {
      connectionError.value = true;
    }
  }

  async function createProject(title: string) {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    const created: Project = await res.json();
    projects.value.push(created);
    await selectProject(created.id);
    notifyChanged("projects", created.id);
    return created;
  }

  async function selectProject(projectId: string) {
    if (projects.value.some((p) => p.id === projectId)) {
      activeProjectId.value = projectId;
    }
  }

  async function createTask(projectId: string, payload: Partial<Task>) {
    return trackMutation(async () => {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const created: Task = await res.json();
      allTasks.value.push(created);
      notifyChanged("tasks", projectId);
      return created;
    });
  }

  async function updateTask(
    projectId: string,
    taskId: string,
    updates: Partial<Task> & { expected_body_hash?: string }
  ) {
    return trackMutation(async () => {
      const allIdx = allTasks.value.findIndex((t) => t.id === taskId && t.project_id === projectId);
      const previous = allIdx !== -1 ? { ...allTasks.value[allIdx] } : null;
      const { expected_body_hash: _expected, ...taskPatch } = updates;
      if (allIdx !== -1) {
        allTasks.value[allIdx] = { ...allTasks.value[allIdx], ...taskPatch };
        allTasks.value.sort((a, b) => a.position - b.position || a.title.localeCompare(b.title));
      }
      const reqSeq = (taskReqSeq.get(taskId) ?? 0) + 1;
      taskReqSeq.set(taskId, reqSeq);
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (res.status === 409) {
        if (previous && taskReqSeq.get(taskId) === reqSeq) {
          const rollbackIdx = allTasks.value.findIndex((t) => t.id === taskId && t.project_id === projectId);
          if (rollbackIdx !== -1) allTasks.value[rollbackIdx] = previous;
          allTasks.value.sort((a, b) => a.position - b.position || a.title.localeCompare(b.title));
        }
        const errBody = (await res.json().catch(() => ({}))) as { current_body_hash?: string };
        throw new ConflictError(errBody.current_body_hash);
      }
      const updated: Task = await res.json();
      // Ignore responses of older PATCHes for the same task (rapid re-moves).
      if (taskReqSeq.get(taskId) !== reqSeq) return updated;
      const freshAllIdx = allTasks.value.findIndex((t) => t.id === taskId && t.project_id === projectId);
      if (freshAllIdx !== -1) allTasks.value[freshAllIdx] = updated;
      allTasks.value.sort((a, b) => a.position - b.position || a.title.localeCompare(b.title));
      notifyChanged("tasks", projectId);
      return updated;
    });
  }

  async function renameProject(projectId: string, title: string) {
    const proj = projects.value.find((p) => p.id === projectId);
    if (proj) proj.title = title;
    await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    notifyChanged("projects", projectId);
  }

  async function reorderProjects(orderedIds: string[]) {
    const map = new Map(projects.value.map((p) => [p.id, p]));
    projects.value = orderedIds.map((id) => map.get(id)).filter((p): p is Project => !!p);
    await Promise.all(
      orderedIds.map((id, idx) =>
        fetch(`/api/projects/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ position: (idx + 1) * 1000 }),
        })
      )
    );
    notifyChanged("projects");
  }

  async function reorderBuckets(projectId: string, buckets: string[]) {
    const proj = projects.value.find((p) => p.id === projectId);
    if (proj) proj.buckets = buckets;
    await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ buckets }),
    });
    notifyChanged("projects", projectId);
  }

  async function addBucket(projectId: string, name: string) {
    const proj = projects.value.find((p) => p.id === projectId);
    if (!proj || proj.buckets.includes(name)) return;
    const next = [...proj.buckets, name];
    await reorderBuckets(projectId, next);
  }

  async function renameBucket(projectId: string, from: string, to: string) {
    const proj = projects.value.find((p) => p.id === projectId);
    if (!proj || !to || from === to) return;
    const next = proj.buckets.map((b) => (b === from ? to : b));
    proj.buckets = next;
    for (const t of allTasks.value) {
      if (t.project_id === projectId && t.status === from) t.status = to;
    }
    await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ buckets: next, rename_bucket: { from, to } }),
    });
    notifyChanged("projects", projectId);
  }

  async function removeBucket(projectId: string, name: string) {
    const proj = projects.value.find((p) => p.id === projectId);
    if (!proj || proj.buckets.length <= 1) return;
    const next = proj.buckets.filter((b) => b !== name);
    await reorderBuckets(projectId, next);
  }

  async function deleteTask(projectId: string, taskId: string) {
    await trackMutation(() =>
      fetch(`/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`, {
        method: "DELETE",
      })
    );
    allTasks.value = allTasks.value.filter((t) => !(t.id === taskId && t.project_id === projectId));
    notifyChanged("tasks", projectId);
  }

  async function loadAllTasks(query?: {
    filter?: string;
    sort?: string;
    limit?: number;
    activeProjectId?: string | null;
  }) {
    const seq = ++viewLoadSeq;
    const genAtStart = mutationGen;
    const params = new URLSearchParams();
    if (query?.filter?.trim()) params.set("filter", query.filter.trim());
    if (query?.sort?.trim()) params.set("sort", query.sort.trim());
    if (query?.limit && query.limit > 0) params.set("limit", String(query.limit));
    if (query?.activeProjectId) params.set("active_project", query.activeProjectId);
    const qs = params.toString();
    try {
      const res = await fetch(qs ? `/api/tasks?${qs}` : "/api/tasks");
      if (seq !== viewLoadSeq) return;
      if (res.status === 400) {
        const body = await res.json().catch(() => ({}));
        filterError.value = typeof body?.error === "string" ? body.error : "Invalid filter syntax";
        connectionError.value = false;
        return;
      }
      if (!res.ok) return;
      filterError.value = null;
      connectionError.value = false;
      const data: Task[] = await res.json();
      if (seq !== viewLoadSeq || pendingMutations > 0 || mutationGen !== genAtStart) return;
      allTasks.value = data;
    } catch {
      connectionError.value = true;
    }
  }

  return reactive({
    allTasks,
    loadAllTasks,
    projects,
    activeProjectId,
    filterError,
    connectionError,
    loadProjects,
    createProject,
    renameProject,
    reorderProjects,
    reorderBuckets,
    addBucket,
    renameBucket,
    removeBucket,
    selectProject,
    createTask,
    updateTask,
    deleteTask,
    dispose: () => channel?.close(),
  });
}

let vaultStore = createVaultStore();

export function useVaultStore() {
  return vaultStore;
}

export function resetVaultStore() {
  vaultStore.dispose();
  vaultStore = createVaultStore();
}
