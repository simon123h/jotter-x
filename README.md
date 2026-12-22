# Jotter-X

[![CI](https://github.com/simon123h/jotter-x/actions/workflows/ci.yml/badge.svg)](https://github.com/simon123h/jotter-x/actions/workflows/ci.yml)
[![Python Version](https://img.shields.io/badge/Python-v3.10+-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Vue Version](https://img.shields.io/badge/Vue.js-v3.5+-4FC08D?logo=vue.js&logoColor=white)](https://vuejs.org/)
[![Lines of Code](https://img.shields.io/endpoint?url=https%3A%2F%2Ftokei.kojix2.net%2Fbadge%2Fgithub%2Fsimon123h%2Fjotter-x%2Flines)](https://github.com/simon123h/jotter-x)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

An experimental fork of [my-tasks](https://github.com/simon123h/my-tasks) (itself inspired by [Jotter](https://github.com/simon123h/jotter)) exploring a **view-DSL architecture**: all tasks from your Markdown vault as a single dataset, with server-side filtering, sorting, and limiting, plus customizable views on top.

## What's Different in Jotter-X

- **Server-side View DSL ([`backend/view_dsl.py`](backend/view_dsl.py)):** `GET /api/tasks` evaluates `filter`, `sort`, `limit`, and `active_project` directly in Python as a single source of truth shared by the web UI and any future API/CLI/MCP consumers.
  - Operators: `==`, `!=`, `<`, `<=`, `>`, `>=`, `in`, `contains`, `and`, `or`, `not`
  - Relative dates: `today`, `-7d`, `+7d`, `-30d` (on `due`, `planned`, `created_at`, `updated_at`)
  - Dynamic variable: `$active` (binds to the currently selected sidebar project on `project`)
- **7 Built-in Views:** `Kanban`, `List`, `Tags`, `Upcoming`, `Recents`, `Review`, and `Eisenhower` — all defaulting to `project == $active` (remove it from the filter bar to query across all projects).
- **Generic View Renderer:** Two reusable layouts (`columns` with optional CSS grid `cols`, and `list` with collapsible groups) plus drag-and-drop mutations mapped to the active `group` field (`status`, `priority`, `tags`, `dateBucket`).
- **Custom Views:** Create, edit, and delete user-defined views from the top bar (persisted in `localStorage`).
- **No `__all__` pseudo-project:** The sidebar lists real projects only; cross-project views are just filters without `project == $active`.

## Features (from `my-tasks`)

- **Kanban board:** Flat-lane columns with 1/2/3-column card grids, drag-and-drop reordering (tasks, columns, projects) with ghost previews, and hidden `done` / `archive` toggles.
- **Task editor:** Markdown notes, `Ctrl+Space` checklist toggle, `Add checklist item` input, `Ctrl+Enter` save, colors, priorities, due/planned dates, and tags.
- **Keyboard-driven:** `↑`/`↓`/`←`/`→` navigation, `Space` multi-select + marquee selection, bulk action bar (`m`, `⇧P`, `p`, `c`, `t`, `⇧V`, `⇧A`), and `?` shortcut cheatsheet.
- **Themes & i18n:** 9 color themes and English / German UI (`localStorage`).

## Run from Source

Requires Python 3.10+ (with `pyyaml`) and Node.js 24+:

```bash
npm install
npm run dev     # starts backend (:8080) + Vite dev server (:5173)
npm run build   # builds frontend/dist/
npm run serve   # serves backend + frontend/dist/ on :8080
```

## Testing

```bash
pytest backend/tests
npm --prefix frontend test
npm run build
```

## Syncing with Upstream

```bash
git fetch upstream
git merge upstream/main
git push origin main
```

## Documentation

- [View DSL Specification](docs/specs/dsl-spec.md)
- [Application Specification](docs/specs/spec.md)
- [Architecture (arc42)](docs/architecture.md)
- [ADRs](docs/adr/0001-minimal-stack.md)
