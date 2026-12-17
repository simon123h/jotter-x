# my-tasks: notes for agents

Minimal, local-first Kanban web UI for managing a Markdown task vault.

## Structure

- `backend/server.py`: Python 3.10+ stdlib `ThreadingHTTPServer` + `pyyaml` API and static file server (defaults `--static` to `../frontend/dist`, `--port` to `8080`, `--vault` from `.env` `VAULT_PATH` or `./vault`).
- `backend/tests/`: `pytest` unit tests and golden vault-format fixture tests (`tests/fixtures/`).
- `frontend/src/`: Vue 3 (Composition API) + TypeScript + Pinia + Vue Router + `lucide-vue-next` + `@vueuse/core`.
  - `components/`: `TopBar.vue`, `ProjectSidebar.vue`, `KanbanBoard.vue`, `TaskCard.vue`, `TaskModal.vue`, `ColumnModal.vue`, `PromptModal.vue`, `SettingsModal.vue`, `ShortcutsModal.vue`, `BulkActionBar.vue`, `BulkPickModal.vue`, `BulkColorModal.vue`, `BulkDateModal.vue`, `BulkTagModal.vue`.
  - `composables/useKeyboard.ts`: Keyboard navigation and shortcut handlers.
  - `stores/`: `vault.ts`, `theme.ts`, `i18n.ts`.
  - `utils/quickAdd.ts`: Inline token parser (`#tag`, `!priority`, `due:`, `plan:`).
- `docs/`: `architecture.md` (arc42), `specs/spec.md`, and `adr/`.
- `.github/workflows/`: `ci.yml` (Python `pytest` + Node 20 `npm run build` & `vitest`) and `release.yml` (builds `my-tasks-vX.Y.Z.zip` with `frontend/dist/` and vendored pure-Python `pyyaml`, stripping `_yaml` native binaries).

## Constraints & Conventions

- **Node.js 24+** for frontend development/CI (`engines.node >= 24.0.0`); runtime deployment via release `.zip` requires Python 3.10+ only.
- **Vite build:** `build.minify` is `false` for readable output.
- **No database/index:** Reads and writes `<vault>/<project>/<task>.md` directly using atomic writes (`os.replace()`), preserving unknown frontmatter keys.
- **Commits:** Use Conventional Commits (`feat`, `fix`, `style`, `refactor`, `test`, `docs`, `chore`, `ci`).

## Commands

- `npm install` (root): installs `frontend/` dependencies via npm workspaces.
- `npm run dev`: starts `backend/server.py` (:8080) and Vite (:5173).
- `npm run build`: runs `vue-tsc -b && vite build`.
- `npm run serve`: serves `backend/server.py` + `frontend/dist/` on :8080.
- `pytest` (backend) and `npm --prefix frontend test` (frontend).
