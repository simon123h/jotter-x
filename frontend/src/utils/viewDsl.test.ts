import { describe, expect, it } from "vitest";
import { BUILT_IN_VIEWS, evaluateView, getDropMutation, hasDslClause, matchesFilter, toggleDslClause } from "./viewDsl";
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
  it("evaluates filter expressions", () => {
    expect(matchesFilter(baseTask, "status != archive")).toBe(true);
    expect(matchesFilter(baseTask, 'tags contains "core" and priority in [high, urgent]')).toBe(true);
    expect(matchesFilter(baseTask, "due != null or planned != null")).toBe(false);
  });

  it("resolves relative dates for created_at and updated_at", () => {
    const today = new Date().toISOString().slice(0, 10);
    const old = "2020-01-01T00:00:00+00:00";
    const recentTask: Task = { ...baseTask, status: "done", created_at: `${today}T09:00:00+00:00`, updated_at: `${today}T10:00:00+00:00` };
    const oldTask: Task = { ...baseTask, id: "t2", status: "done", created_at: old, updated_at: old };

    const recentsView = BUILT_IN_VIEWS.find((v) => v.id === "recents")!;
    const reviewView = BUILT_IN_VIEWS.find((v) => v.id === "review")!;

    expect(evaluateView([recentTask, oldTask], recentsView).flatMap((g) => g.tasks.map((t) => t.id))).toEqual(["t1"]);
    expect(evaluateView([recentTask, oldTask], reviewView).flatMap((g) => g.tasks.map((t) => t.id))).toEqual(["t1"]);
  });

  it("groups multi-tag tasks and computes drop mutations", () => {
    const multi = { ...baseTask, tags: ["core", "ui"] };
    const tagsView = BUILT_IN_VIEWS.find((v) => v.id === "tags")!;
    const groups = evaluateView([multi], tagsView);
    expect(groups.map((g) => g.key)).toEqual(["core", "ui"]);
    expect(getDropMutation("tags", "core", "backend", multi)).toEqual({ tags: ["ui", "backend"] });
    expect(getDropMutation("status", "todo", "doing", multi)).toEqual({ status: "doing" });
    expect(getDropMutation("eisenhower", "Do First", "Schedule", multi)).toBeNull();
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

  it("resolves $active for project filter expressions", () => {
    expect(matchesFilter(baseTask, "project == $active", "work")).toBe(true);
    expect(matchesFilter(baseTask, "project == $active", "personal")).toBe(false);
    expect(matchesFilter(baseTask, "project in [$active, shared]", "work")).toBe(true);
    expect(matchesFilter(baseTask, "project == $active", null)).toBe(false);

    const otherTask: Task = { ...baseTask, id: "t2", project_id: "personal" };
    const listView = BUILT_IN_VIEWS.find((v) => v.id === "list")!;
    expect(evaluateView([baseTask, otherTask], listView, ["todo"], "work").flatMap((g) => g.tasks.map((t) => t.id))).toEqual(["t1"]);
  });
});
