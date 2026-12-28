import { describe, expect, it } from "vitest";
import { BUILT_IN_VIEWS, combineFilters, getDropMutation, groupTasks, hasDslClause, inferCreateDefaults, toggleDslClause } from "./viewDsl";
import type { Task } from "../stores/vault";

const baseTask: Task = {
  id: "t1",
  project_id: "work",
  title: "Ship DSL",
  status: "todo",
  position: 1000,
  tags: ["core"],
  due_date: null,
  planned_date: null,
  priority: "high",
  color: null,
  body: "",
  updated_at: "2026-12-17T00:00:00+00:00",
};

describe("viewDsl", () => {
  it("groups multi-tag tasks and computes drop mutations", () => {
    const multi = { ...baseTask, tags: ["core", "ui"] };
    const tagsView = BUILT_IN_VIEWS.find((v) => v.id === "tags")!;
    const groups = groupTasks([multi], tagsView);
    expect(groups.map((g) => g.key)).toEqual(["core", "ui"]);
    expect(getDropMutation("tags", "core", "backend", multi)).toEqual({ tags: ["ui", "backend"] });
    expect(getDropMutation("status", "todo", "doing", multi)).toEqual({ status: "doing" });
    expect(getDropMutation("eisenhower", "Schedule", "Do First", multi)).toEqual({ priority: "urgent" });
    expect(getDropMutation("eisenhower", "Do First", "Schedule", { ...multi, planned_date: new Date().toISOString().slice(0, 10) })).toEqual({ priority: "high", planned_date: null });
    expect(getDropMutation("eisenhower", "Schedule", "Delegate", multi)).toEqual({ priority: "medium", planned_date: new Date().toISOString().slice(0, 10) });
    expect(getDropMutation("eisenhower", "Do First", "Eliminate", multi)).toEqual({ priority: "low" });
  });

  it("toggles and detects DSL filter pill clauses", () => {
    const start = "status != archive";
    const withImp = toggleDslClause(start, "!important");
    expect(withImp).toBe("status != archive and priority in [high, urgent]");
    expect(hasDslClause(withImp, "!important")).toBe(true);
    expect(toggleDslClause(withImp, "!important")).toBe("status != archive");

    const withRecent = toggleDslClause("", "recent:7d");
    expect(withRecent).toBe("created_at >= -7d");
    expect(hasDslClause(withRecent, "recent:7d")).toBe(true);
  });

  it("infers create defaults from unambiguous DSL filters", () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(
      inferCreateDefaults('project == $active and status == doing and priority == urgent and tags contains "bug" and due == today', "work"),
    ).toEqual({
      project_id: "work",
      status: "doing",
      priority: "urgent",
      tags: ["bug"],
      due_date: today,
    });
    expect(inferCreateDefaults("project == work and (due != null or planned != null)", "personal")).toEqual({
      project_id: "work",
    });
    expect(inferCreateDefaults("status == todo or status == doing", "work")).toEqual({});
  });

  it("pins and orders explicit columns for tag boards", () => {
    const t1: Task = { ...baseTask, id: "t1", tags: ["review", "noise"] };
    const t2: Task = { ...baseTask, id: "t2", tags: ["triage"] };
    const t3: Task = { ...baseTask, id: "t3", tags: ["other"] };
    const view = {
      id: "board",
      name: "Board",
      layout: "columns" as const,
      group: "tags" as const,
      columns: ["triage", "in-progress", "review"],
    };
    const groups = groupTasks([t1, t2, t3], view);
    expect(groups.map((g) => g.key)).toEqual(["triage", "in-progress", "review"]);
    expect(groups.map((g) => g.tasks.map((t) => t.id))).toEqual([["t2"], [], ["t1"]]);
  });

  it("combines base view filter with extra search input and done/archive overrides", () => {
    const base = "project == $active and status != done and status != archive";
    expect(combineFilters(base, "")).toBe(base);
    expect(combineFilters(base, "milk")).toBe(`(${base}) and (milk)`);
    expect(combineFilters(base, undefined, { includeDone: true })).toBe("project == $active and status != archive");
    expect(combineFilters(base, "milk", { includeDone: true, includeArchive: true })).toBe("(project == $active) and (milk)");
  });

  it("wires cross-project drop mutation when grouped by project", () => {
    expect(getDropMutation("project", "work", "personal", baseTask)).toEqual({ project_id: "personal" });
    expect(getDropMutation("project", "work", "work", baseTask)).toBeNull();
  });
});
