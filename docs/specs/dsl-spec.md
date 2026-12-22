# View DSL Specification

A minimal, data-driven view architecture built on **two generic renderers** (`columns` and `list`) and a **filter / group / sort DSL**.

## 1. View Definition

Each view (built-in or user-defined) is a declarative query:

```yaml
name: Upcoming
layout: list          # "columns" | "list"
gridCols: 0           # optional grid column count (e.g. 2 for 2x2 Eisenhower)
columns: []           # optional explicit column order/subset (e.g. [triage, in-progress, review])
filter: due != null or planned != null
group: dateBucket     # "status" | "priority" | "tags" | "dateBucket" | "project" | "none"
sort: due asc, priority desc
limit: 0              # 0 = unlimited
```

Every view queries the full set of **all tasks** (`GET /api/tasks`). Filtering by the currently selected project is expressed directly in `filter` using `project == $active`.

## 2. DSL Clauses

### `filter`
Boolean expression over task fields (`status`, `priority`, `tags`, `due`, `planned`, `created_at`, `updated_at`, `project`, `title`):
- Operators: `==`, `!=`, `<`, `<=`, `>`, `>=`, `in`, `contains`, `and`, `or`, `not`
- Relative dates: `today`, `-7d`, `+7d`, `-30d`
- Dynamic variables: `$active` (currently selected project ID, for `project` field)
- Examples:
  - `project == $active and status != archive`
  - `updated_at < -30d and status != done`
  - `tags contains "work" and priority in [high, urgent]`

### `group`
Determines how tasks are bucketed into sections/columns:
- `status`: Project buckets (`todo`, `doing`, `done`, …)
- `priority`: `urgent`, `high`, `medium`, `low`, `none`
- `tags`: Multi-value fan-out (a task with `["work", "urgent"]` appears in both groups; keyed as `${groupKey}:${task.id}`). When `columns` is set, only those pinned tags are shown in the given order (GitLab-style issue boards).
- `dateBucket`: `Overdue`, `Today`, `This Week`, `Later` (computed from `due_date ?? planned_date`)
- `project`: Grouped by `project_id`
- `none`: Single flat group

### `sort` & `limit`
- Comma-separated `<field> [asc|desc]`, e.g. `updated_at desc`, `position asc`.
- `limit`: Optional cap on total rendered tasks (e.g. `50` for Recents).

### `layout` & `gridCols`
- `columns`: Horizontal columns (`flex-direction: row`), or a CSS grid when `gridCols > 0` (e.g. `gridCols: 2` for 2×2).
- `list`: Vertical collapsible sections (or flat list when `group: none`).

## 3. Built-in Views

| View | `layout` | `gridCols` | `filter` | `group` | `sort` | `limit` |
| --- | --- | --- | --- | --- | --- | --- |
| **Kanban** | `columns` | — | `project == $active and status != done and status != archive` | `status` | `position asc` | — |
| **List** | `list` | — | `project == $active and status != done and status != archive` | `status` | `position asc` | — |
| **Tags** | `columns` | — | `project == $active and status != done and status != archive` | `tags` | `position asc` | — |
| **Upcoming** | `list` | — | `project == $active and status != done and status != archive and (due != null or planned != null)` | `dateBucket` | `due asc` | — |
| **Recents** | `list` | — | `project == $active and status != done and status != archive and created_at >= -7d` | `none` | `created_at desc` | `50` |
| **Review** | `list` | — | `project == $active and status == done and updated_at >= -7d` | `project` | `updated_at desc` | — |
| **Eisenhower** | `columns` | `2` | `project == $active and status != done and status != archive` | `eisenhower` | `priority desc` | — |

## 4. Drag-and-Drop (`onDrop`)

Drag-and-drop behavior is bound to the `group` field, so user-defined views inherit it automatically:

| `group` | Drop Mutation |
| --- | --- |
| `status` | Set `task.status = targetGroup` |
| `priority` | Set `task.priority = targetGroup` |
| `tags` | Remove `fromGroup` from `task.tags`, add `targetGroup` |
| `dateBucket` | Set `task.planned_date` to the target bucket's start date |
| `project` | Move task to `targetGroup` project (or disabled if cross-project move unsupported) |
| `eisenhower` | Updates `priority` (and `planned_date` if needed) so the task lands in the target quadrant (`Do First`, `Schedule`, `Delegate`, `Eliminate`) |
| `none` | Intra-group reordering only (`position` updated) |

## 5. Backend Evaluation

- `backend/view_dsl.py` is the single source of truth for `filter`, `sort`, `limit`, and `$active` project binding.
- `GET /api/tasks` accepts `filter`, `sort`, `limit`, `active_project`, and `exclude` query parameters.
- The frontend (`frontend/src/utils/viewDsl.ts`) only handles grouping (`groupTasks`) and drag-and-drop mutations (`getDropMutation`).
