import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useViewsStore } from "./views";

describe("useViewsStore", () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => data.set(k, v),
      removeItem: (k: string) => data.delete(k),
      clear: () => data.clear(),
    });
    setActivePinia(createPinia());
  });

  it("creates, updates, persists, and deletes custom views without touching built-ins", () => {
    const store = useViewsStore();
    const initialCount = store.allViews.length;

    const created = store.saveView({
      name: "Urgent Work",
      layout: "list",
      scope: "all",
      group: "project",
      filter: "priority == urgent",
      sort: "due asc",
    });

    expect(created.id).toBe("urgent-work");
    expect(store.isCustomView(created.id)).toBe(true);
    expect(store.isCustomView("kanban")).toBe(false);
    expect(store.allViews.length).toBe(initialCount + 1);

    // Update existing custom view
    store.saveView({ ...created, name: "Urgent Tasks", limit: 20 });
    expect(store.customViews.find((v) => v.id === created.id)?.name).toBe("Urgent Tasks");
    expect(store.customViews.find((v) => v.id === created.id)?.limit).toBe(20);

    // Re-initialize store to verify persistence
    setActivePinia(createPinia());
    const reloaded = useViewsStore();
    expect(reloaded.customViews.find((v) => v.id === created.id)?.name).toBe("Urgent Tasks");

    // Delete built-in is ignored
    reloaded.deleteView("kanban");
    expect(reloaded.allViews.some((v) => v.id === "kanban")).toBe(true);

    // Delete custom view works
    reloaded.deleteView(created.id);
    expect(reloaded.customViews).toHaveLength(0);
    expect(reloaded.allViews.length).toBe(initialCount);
  });
});
