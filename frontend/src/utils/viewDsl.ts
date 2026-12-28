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
  gridCols?: number;
  columns?: string[];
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
  { id: "kanban", name: "Kanban", layout: "columns", filter: "project == $active and status != done and status != archive", group: "status", sort: "position asc" },
  { id: "list", name: "List", layout: "list", filter: "project == $active and status != done and status != archive", group: "status", sort: "position asc" },
  { id: "tags", name: "Tags", layout: "columns", filter: "project == $active and status != done and status != archive", group: "tags", sort: "position asc" },
  { id: "upcoming", name: "Upcoming", layout: "list", filter: "project == $active and status != done and status != archive and (due != null or planned != null)", group: "dateBucket", sort: "due asc" },
  { id: "recents", name: "Recents", layout: "list", filter: "project == $active and status != done and status != archive and created_at >= -7d", group: "none", sort: "created_at desc", limit: 50 },
  { id: "review", name: "Review", layout: "list", filter: "project == $active and status == done and updated_at >= -7d", group: "project", sort: "updated_at desc" },
  { id: "eisenhower", name: "Eisenhower", layout: "columns", gridCols: 2, filter: "project == $active and status != done and status != archive", group: "eisenhower", sort: "priority desc" },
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

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function resolveDateToken(token: string): string {
  const m = token.match(/^([+-]?\d+)d$/);
  const d = new Date();
  if (token === "today") return formatLocalDate(d);
  if (m) {
    d.setDate(d.getDate() + Number(m[1]));
    return formatLocalDate(d);
  }
  return token;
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

/**
 * Groups tasks returned by the backend DSL query (`GET /api/tasks`).
 * Filtering, sorting, and limiting are evaluated server-side in `backend/view_dsl.py`.
 */
export function groupTasks(tasks: Task[], view: ViewDef, projectBuckets: string[] = []): ViewGroup[] {
  if (view.group === "none") {
    return [{ key: "all", label: view.name, tasks }];
  }

  const pinned = view.columns?.map((c) => c.trim()).filter(Boolean);
  const hasPinned = !!pinned && pinned.length > 0;
  const pinnedSet = hasPinned ? new Set(pinned) : null;

  const map = new Map<string, Task[]>();
  const seedKeys = hasPinned
    ? pinned!
    : view.group === "status"
      ? projectBuckets
      : view.group === "priority"
        ? ["urgent", "high", "medium", "low", "none"]
        : view.group === "dateBucket"
          ? ["Overdue", "Today", "This Week", "Later"]
          : view.group === "eisenhower"
            ? ["Do First", "Schedule", "Delegate", "Eliminate"]
            : [];
  for (const k of seedKeys) map.set(k, []);

  for (const t of tasks) {
    if (view.group === "tags") {
      const keys = t.tags.length ? t.tags : ["untagged"];
      for (const k of keys) {
        if (pinnedSet && !pinnedSet.has(k)) continue;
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
    if (pinnedSet && !pinnedSet.has(key)) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(t);
  }

  return Array.from(map.entries()).map(([key, list]) => ({ key, label: key, tasks: list }));
}

export function combineFilters(base?: string, extra?: string, opts?: { includeDone?: boolean; includeArchive?: boolean }): string | undefined {
  let b = base?.trim() ?? "";
  if (b && opts?.includeDone) {
    b = b.replace(/\band\s+status\s*!=\s*done\b|\bstatus\s*!=\s*done\s+and\b|\bstatus\s*!=\s*done\b/gi, "").replace(/\s+/g, " ").trim();
  }
  if (b && opts?.includeArchive) {
    b = b.replace(/\band\s+status\s*!=\s*archive\b|\bstatus\s*!=\s*archive\s+and\b|\bstatus\s*!=\s*archive\b/gi, "").replace(/\s+/g, " ").trim();
  }
  const e = extra?.trim() ?? "";
  if (b && e) return `(${b}) and (${e})`;
  return b || e || undefined;
}

export function inferCreateDefaults(filter?: string, activeProjectId?: string | null): Partial<Task> {
  if (!filter || !filter.trim()) return {};
  // Skip top-level OR expressions since defaults would be ambiguous.
  const hasTopLevelOr = (() => {
    let depth = 0;
    let inQuote: string | null = null;
    for (let i = 0; i < filter.length; i++) {
      const ch = filter[i];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
        continue;
      }
      if (ch === '"' || ch === "'") inQuote = ch;
      else if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (depth === 0 && /^or\b/i.test(filter.slice(i)) && (i === 0 || /\s/.test(filter[i - 1]))) {
        return true;
      }
    }
    return false;
  })();
  if (hasTopLevelOr) return {};

  const defaults: Partial<Task> = {};
  const tags: string[] = [];
  for (const part of splitAndClauses(filter)) {
    const clean = part.replace(/^\(|\)$/g, "").trim();
    if (/^not\b/i.test(clean)) continue;
    const m = clean.match(/^(\w+)\s+(==|contains)\s+(.+)$/);
    if (!m) continue;
    const [, field, op, rawVal] = m;
    const val = rawVal.trim().replace(/^["']|["']$/g, "");
    if (!val || val === "null") continue;
    if (op === "==" && field === "project") {
      defaults.project_id = val === "$active" ? (activeProjectId ?? undefined) : val;
    } else if (op === "==" && field === "status") {
      defaults.status = val;
    } else if (op === "==" && field === "priority") {
      defaults.priority = val;
    } else if (op === "==" && field === "due") {
      defaults.due_date = resolveDateToken(val);
    } else if (op === "==" && field === "planned") {
      defaults.planned_date = resolveDateToken(val);
    } else if (op === "contains" && field === "tags") {
      if (!tags.includes(val)) tags.push(val);
    }
  }
  if (tags.length > 0) defaults.tags = tags;
  return defaults;
}

export function getDropMutation(
  group: GroupField,
  fromGroup: string,
  targetGroup: string,
  task: Task,
): Partial<Task> | null {
  if (fromGroup === targetGroup) return null;
  if (group === "status") return { status: targetGroup };
  if (group === "project") return { project_id: targetGroup };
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
  if (group === "eisenhower") {
    const today = resolveDateToken("today");
    const week = resolveDateToken("+7d");
    const urgentPlanned = task.planned_date != null && task.planned_date <= week;
    const urgentDue = task.due_date != null && task.due_date <= week;
    if (targetGroup === "Do First") return { priority: "urgent" };
    if (targetGroup === "Schedule") {
      return urgentPlanned ? { priority: "high", planned_date: null } : { priority: "high" };
    }
    if (targetGroup === "Delegate") {
      return urgentDue ? { priority: "medium" } : { priority: "medium", planned_date: today };
    }
    if (targetGroup === "Eliminate") {
      return urgentPlanned ? { priority: "low", planned_date: null } : { priority: "low" };
    }
  }
  return null;
}
