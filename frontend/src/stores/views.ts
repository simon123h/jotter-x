import { computed, reactive, ref } from "vue";
import { BUILT_IN_VIEWS, type ViewDef } from "../utils/viewDsl";

const STORAGE_KEY = "my-tasks:custom-views";

function loadCustomViews(): ViewDef[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function createViewsStore() {
  const customViews = ref<ViewDef[]>(loadCustomViews());
  const builtInIds = new Set(BUILT_IN_VIEWS.map((v) => v.id));

  const allViews = computed<ViewDef[]>(() => [...BUILT_IN_VIEWS, ...customViews.value]);

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customViews.value));
    } catch {
      // ignore storage errors
    }
  }

  function isCustomView(id: string): boolean {
    return !builtInIds.has(id) && customViews.value.some((v) => v.id === id);
  }

  function slugify(name: string): string {
    const base = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "view";
    let candidate = base;
    let i = 2;
    const taken = new Set(allViews.value.map((v) => v.id));
    while (taken.has(candidate)) {
      candidate = `${base}-${i++}`;
    }
    return candidate;
  }

  function saveView(input: Omit<ViewDef, "id"> & { id?: string }): ViewDef {
    const clean: ViewDef = {
      id: input.id && !builtInIds.has(input.id) ? input.id : slugify(input.name),
      name: input.name.trim(),
      layout: input.layout,
      gridCols: input.layout === "columns" && input.gridCols && input.gridCols > 0 ? input.gridCols : undefined,
      columns: (() => {
        const cleanCols = input.columns?.map((c) => c.trim()).filter(Boolean);
        return cleanCols && cleanCols.length > 0 ? cleanCols : undefined;
      })(),
      filter: input.filter?.trim() || undefined,
      group: input.group,
      sort: input.sort?.trim() || undefined,
      limit: input.limit && input.limit > 0 ? input.limit : undefined,
    };
    const idx = customViews.value.findIndex((v) => v.id === clean.id);
    if (idx !== -1) customViews.value[idx] = clean;
    else customViews.value.push(clean);
    persist();
    return clean;
  }

  function deleteView(id: string) {
    if (builtInIds.has(id)) return;
    customViews.value = customViews.value.filter((v) => v.id !== id);
    persist();
  }

  return reactive({
    customViews,
    allViews,
    isCustomView,
    saveView,
    deleteView,
  });
}

let viewsStore = createViewsStore();

export function useViewsStore() {
  return viewsStore;
}

export function resetViewsStore() {
  viewsStore = createViewsStore();
}
