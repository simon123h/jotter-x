import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "./quickAdd";

describe("parseQuickAdd", () => {
  it("extracts tags, priority, due_date, and planned_date", () => {
    const res = parseQuickAdd("Fix login bug !high #auth #urgent due:2026-12-20 plan:2026-W51");
    expect(res).toEqual({
      title: "Fix login bug",
      tags: ["auth", "urgent"],
      priority: "high",
      due_date: "2026-12-20",
      planned_date: "2026-W51",
      status: null,
      matchedTokens: ["!high", "#auth", "#urgent", "due:2026-12-20", "plan:2026-W51"],
    });
  });

  it("defaults to Untitled Task when only tokens are provided", () => {
    const res = parseQuickAdd("#ops !low");
    expect(res.title).toBe("Untitled Task");
    expect(res.tags).toEqual(["ops"]);
    expect(res.priority).toBe("low");
  });

  it("does not treat ambiguous 'tom' as a date keyword", () => {
    const res = parseQuickAdd("Call Tom about release");
    expect(res.title).toBe("Call Tom about release");
    expect(res.due_date).toBeNull();
    expect(res.planned_date).toBeNull();
  });
});
