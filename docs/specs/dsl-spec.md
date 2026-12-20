# View DSL Specification

A minimal, data-driven view architecture built on **two generic renderers** (`columns` and `list`) and a **filter / group / sort DSL**.

## 1. View Definition

Each view (built-in or user-defined) is a declarative query:

```yaml
name: Upcoming
layout: list          # "columns" | "list"
cols: 0               # optional grid column count (e.g. 2 for 2x2 Eisenhower)
scope: all            # "project" (active project) | "all" (all projects)
filter: due != null or planned != null
group: dateBucket     # "status" | "priority" | "tags" | "dateBucket" | "project" | "none"
sort: due asc, priority desc
limit: 0              # 0 = unlimited
```

## 2. DSL Clauses

### `filter`
Boolean expression over task fields (`status`, `priority`, `tags`, `due`, `planned`, `updated_at`, `project`, `title`):
- Operators: `==`, `!=`, `<`, `<=`, `>`, `>=`, `in`, `contains`, `and`, `or`, `not`
- Relative dates: `today`, `-7d`, `+7d`, `-30d`
- Examples:
  - `status != archive`
  - `updated_at < -30d and status != done`
  - `tags contains "work" and priority in [high, urgent]`

### `group`
Determines how tasks are bucketed into sections/columns:
- `status`: Project buckets (`todo`, `doing`, `done`, …)
- `priority`: `urgent`, `high`, `medium`, `low`, `none`
- `tags`: Multi-value fan-out (a task with `["work", "urgent"]` appears in both groups; keyed as `${groupKey}:${task.id}`)
- `dateBucket`: `Overdue`, `Today`, `This Week`, `Later` (computed from `due_date ?? planned_date`)
- `project`: Grouped by `project_id`
- `none`: Single flat group

### `sort` & `limit`
- Comma-separated `<field> [asc|desc]`, e.g. `updated_at desc`, `position asc`.
- `limit`: Optional cap on total rendered tasks (e.g. `50` for Recents).

### `layout` & `cols`
- `columns`: Horizontal columns (`flex-direction: row`), or a CSS grid when `cols > 0` (e.g. `cols: 2` for 2×2).
- `list`: Vertical collapsible sections (or flat list when `group: none`).

## 3. Built-in Views

| View | `scope` | `layout` | `cols` | `filter` | `group` | `sort` | `limit` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Kanban** | `project` | `columns` | — | `status != archive` | `status` | `position asc` | — |
| **List** | `project` | `list` | — | `status != archive` | `status` | `position asc` | — |
| **Tags** | `all` | `columns` | — | `status != archive` | `tags` | `position asc` | — |
| **Upcoming** | `all` | `list` | — | `due != null or planned != null` | `dateBucket` | `due asc` | — |
| **Recents** | `all` | `list` | — | `created_at >= -7d` | `none` | `created_at desc` | `50` |
| **Review** | `all` | `list` | — | `status == done and updated_at >= -7d` | `project` | `updated_at desc` | — |
| **Eisenhower** | `all` | `columns` | `2` | `status != done and status != archive` | `eisenhower` | `priority desc` | — |

## 4. Drag-and-Drop (`onDrop`)

Drag-and-drop behavior is bound to the `group` field, so user-defined views inherit it automatically:

| `group` | Drop Mutation |
| --- | --- |
| `status` | Set `task.status = targetGroup` |
| `priority` | Set `task.priority = targetGroup` |
| `tags` | Remove `fromGroup` from `task.tags`, add `targetGroup` |
| `dateBucket` | Set `task.planned_date` to the target bucket's start date |
| `project` | Move task to `targetGroup` project (or disabled if cross-project move unsupported) |
| `none` / `eisenhower` | Read-only (cross-group drop disabled) |

## 5. Backend Requirement

- Add `GET /api/tasks` (leveraging `_TASK_CACHE`) to return tasks across all projects for `scope: all` views.
