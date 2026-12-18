import { describe, expect, it } from "vitest";
import { BUILT_IN_VIEWS, evaluateView, getDropMutation, matchesFilter } from "./viewDsl";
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

  it("groups multi-tag tasks and computes drop mutations", () => {
    const multi = { ...baseTask, tags: ["core", "ui"] };
    const tagsView = BUILT_IN_VIEWS.find((v) => v.id === "tags")!;
    const groups = evaluateView([multi], tagsView);
    expect(groups.map((g) => g.key)).toEqual(["core", "ui"]);
    expect(getDropMutation("tags", "core", "backend", multi)).toEqual({ tags: ["ui", "backend"] });
    expect(getDropMutation("status", "todo", "doing", multi)).toEqual({ status: "doing" });
    expect(getDropMutation("eisenhower", "Do First", "Schedule", multi)).toBeNull();
  });
});
