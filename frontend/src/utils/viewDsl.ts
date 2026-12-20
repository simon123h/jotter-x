import type { Task } from "../stores/vault";

export type ViewLayout = "columns" | "list";
export type GroupField =
  | "status"
  | "priority"
  | "tags"
  | "dateBucket"
  | "project"
  | "eisenhower"
  | "none";

export interface ViewDef {
  id: string;
  name: string;
  layout: ViewLayout;
  cols?: number;
  filter?: string;
  group: GroupField;
  sort?: string;
  limit?: number;
}

export interface ViewGroup {
  key: string;
  label: string;
  tasks: Task[];
}

export const BUILT_IN_VIEWS: ViewDef[] = [
  { id: "kanban", name: "Kanban", layout: "columns", filter: "project == $active and status != archive", group: "status", sort: "position asc" },
  { id: "list", name: "List", layout: "list", filter: "project == $active and status != archive", group: "status", sort: "position asc" },
  { id: "tags", name: "Tags", layout: "columns", filter: "status != archive", group: "tags", sort: "position asc" },
  { id: "upcoming", name: "Upcoming", layout: "list", filter: "due != null or planned != null", group: "dateBucket", sort: "due asc" },
  { id: "recents", name: "Recents", layout: "list", filter: "created_at >= -7d", group: "none", sort: "created_at desc", limit: 50 },
  { id: "review", name: "Review", layout: "list", filter: "status == done and updated_at >= -7d", group: "project", sort: "updated_at desc" },
  { id: "eisenhower", name: "Eisenhower", layout: "columns", cols: 2, filter: "status != done and status != archive", group: "eisenhower", sort: "priority desc" },
];

export const FILTER_PILL_DSL: Record<string, string> = {
  "plan:1d": "planned <= today and status != done",
  "due:7d": "due <= +6d and status != done",
  "!important": "priority in [high, urgent]",
  "recent:7d": "created_at >= -7d",
  "review:7d": "status == done and updated_at >= -7d",
};

function splitAndClauses(filter: string): string[] {
  return filter
    .split(/\s+and\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function hasDslClause(filter: string, tokenOrClause: string): boolean {
  const clause = FILTER_PILL_DSL[tokenOrClause] ?? tokenOrClause;
  const parts = splitAndClauses(filter).map((s) => s.toLowerCase());
  const needed = splitAndClauses(clause).map((s) => s.toLowerCase());
  return needed.length > 0 && needed.every((n) => parts.includes(n));
}

export function toggleDslClause(filter: string, tokenOrClause: string): string {
  const clause = FILTER_PILL_DSL[tokenOrClause] ?? tokenOrClause;
  const parts = splitAndClauses(filter);
  const needed = splitAndClauses(clause);
  const neededLower = needed.map((s) => s.toLowerCase());
  const active = hasDslClause(filter, clause);
  if (active) {
    return parts.filter((p) => !neededLower.includes(p.toLowerCase())).join(" and ");
  }
  const next = [...parts];
  for (const n of needed) {
    if (!next.some((p) => p.toLowerCase() === n.toLowerCase())) next.push(n);
  }
  return next.join(" and ");
}

const PRIORITY_RANK: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1, none: 0 };

function resolveDateToken(token: string): string {
  const m = token.match(/^([+-]?\d+)d$/);
  const d = new Date();
  if (token === "today") return d.toISOString().slice(0, 10);
  if (m) {
    d.setDate(d.getDate() + Number(m[1]));
    return d.toISOString().slice(0, 10);
  }
  return token;
}

function getField(task: Task, field: string): unknown {
  if (field === "due") return task.due_date;
  if (field === "planned") return task.planned_date;
  if (field === "project") return task.project_id;
  return (task as unknown as Record<string, unknown>)[field];
}

function resolveValueToken(val: string, field: string, activeProjectId?: string | null): string {
  if (field === "project" && val === "$active") return activeProjectId ?? "";
  if (field === "due" || field === "planned" || field === "updated_at" || field === "created_at") {
    return resolveDateToken(val);
  }
  return val;
}

function evalAtom(task: Task, expr: string, activeProjectId?: string | null): boolean {
  const trimmed = expr.trim();
  if (trimmed.startsWith("not ")) return !evalAtom(task, trimmed.slice(4), activeProjectId);
  const m = trimmed.match(/^(\w+)\s+(==|!=|<=|>=|<|>|in|contains)\s+(.+)$/);
  if (!m) return true;
  const [, field, op, rawVal] = m;
  const actual = getField(task, field);
  const valStr = rawVal.trim().replace(/^["']|["']$/g, "");

  if (op === "contains") {
    const target = resolveValueToken(valStr, field, activeProjectId).toLowerCase();
    if (Array.isArray(actual)) return actual.some((v) => String(v).toLowerCase() === target);
    return String(actual ?? "").toLowerCase().includes(target);
  }
  if (op === "in") {
    const items = rawVal
      .replace(/^\[|\]$/g, "")
      .split(",")
      .map((s) => resolveValueToken(s.trim().replace(/^["']|["']$/g, ""), field, activeProjectId).toLowerCase());
    return items.includes(String(actual ?? "").toLowerCase());
  }
  if (valStr === "null") {
    return op === "==" ? actual == null : actual != null;
  }
  const cmpVal = resolveValueToken(valStr, field, activeProjectId);
  const actualStr = actual == null ? "" : String(actual).slice(0, 10);
  if (op === "==") return String(actual ?? "").toLowerCase() === cmpVal.toLowerCase();
  if (op === "!=") return String(actual ?? "").toLowerCase() !== cmpVal.toLowerCase();
  if (actual == null) return false;
  if (op === "<") return actualStr < cmpVal;
  if (op === "<=") return actualStr <= cmpVal;
  if (op === ">") return actualStr > cmpVal;
  if (op === ">=") return actualStr >= cmpVal;
  return true;
}

export function matchesFilter(task: Task, filter?: string, activeProjectId?: string | null): boolean {
  if (!filter || !filter.trim()) return true;
  return filter.split(/\s+or\s+/i).some((orPart) =>
    orPart.split(/\s+and\s+/i).every((andPart) => evalAtom(task, andPart, activeProjectId)),
  );
}

function sortTasks(tasks: Task[], sort?: string): Task[] {
  if (!sort || !sort.trim()) return tasks;
  const clauses = sort.split(",").map((c) => {
    const [field, dir = "asc"] = c.trim().split(/\s+/);
    return { field, desc: dir.toLowerCase() === "desc" };
  });
  return [...tasks].sort((a, b) => {
    for (const { field, desc } of clauses) {
      let va = getField(a, field);
      let vb = getField(b, field);
      if (field === "priority") {
        va = PRIORITY_RANK[String(va ?? "none")] ?? 0;
        vb = PRIORITY_RANK[String(vb ?? "none")] ?? 0;
      }
      if (va == null && vb == null) continue;
      if (va == null) return 1;
      if (vb == null) return -1;
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
      if (cmp !== 0) return desc ? -cmp : cmp;
    }
    return 0;
  });
}

function dateBucketFor(task: Task): string {
  const d = task.due_date ?? task.planned_date;
  if (!d) return "Later";
  const today = resolveDateToken("today");
  const week = resolveDateToken("+7d");
  if (d < today) return "Overdue";
  if (d === today) return "Today";
  if (d <= week) return "This Week";
  return "Later";
}

function eisenhowerFor(task: Task): string {
  const important = task.priority === "urgent" || task.priority === "high";
  const week = resolveDateToken("+7d");
  const d = task.due_date ?? task.planned_date;
  const urgent = task.priority === "urgent" || (d != null && d <= week);
  if (important && urgent) return "Do First";
  if (important) return "Schedule";
  if (urgent) return "Delegate";
  return "Eliminate";
}

export function evaluateView(
  tasks: Task[],
  view: ViewDef,
  projectBuckets: string[] = [],
  activeProjectId?: string | null,
): ViewGroup[] {
  let filtered = sortTasks(tasks.filter((t) => matchesFilter(t, view.filter, activeProjectId)), view.sort);
  if (view.limit && view.limit > 0) filtered = filtered.slice(0, view.limit);

  if (view.group === "none") {
    return [{ key: "all", label: view.name, tasks: filtered }];
  }

  const map = new Map<string, Task[]>();
  const seedKeys =
    view.group === "status"
      ? projectBuckets
      : view.group === "priority"
        ? ["urgent", "high", "medium", "low", "none"]
        : view.group === "dateBucket"
          ? ["Overdue", "Today", "This Week", "Later"]
          : view.group === "eisenhower"
            ? ["Do First", "Schedule", "Delegate", "Eliminate"]
            : [];
  for (const k of seedKeys) map.set(k, []);

  for (const t of filtered) {
    if (view.group === "tags") {
      const keys = t.tags.length ? t.tags : ["untagged"];
      for (const k of keys) {
        if (!map.has(k)) map.set(k, []);
        map.get(k)!.push(t);
      }
      continue;
    }
    const key =
      view.group === "status"
        ? t.status
        : view.group === "priority"
          ? t.priority
          : view.group === "dateBucket"
            ? dateBucketFor(t)
            : view.group === "eisenhower"
              ? eisenhowerFor(t)
              : t.project_id;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(t);
  }

  return Array.from(map.entries()).map(([key, list]) => ({ key, label: key, tasks: list }));
}

export function getDropMutation(
  group: GroupField,
  fromGroup: string,
  targetGroup: string,
  task: Task,
): Partial<Task> | null {
  if (fromGroup === targetGroup) return null;
  if (group === "status") return { status: targetGroup };
  if (group === "priority") return { priority: targetGroup as Task["priority"] };
  if (group === "tags") {
    const next = task.tags.filter((t) => t !== fromGroup);
    if (targetGroup !== "untagged" && !next.includes(targetGroup)) next.push(targetGroup);
    return { tags: next };
  }
  if (group === "dateBucket") {
    const today = resolveDateToken("today");
    const planned = targetGroup === "Today" ? today : targetGroup === "This Week" ? resolveDateToken("+1d") : null;
    return { planned_date: planned };
  }
  return null;
}
