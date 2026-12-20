import { describe, expect, it } from "vitest";
import { BUILT_IN_VIEWS, getDropMutation, groupTasks, hasDslClause, toggleDslClause } from "./viewDsl";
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
});
