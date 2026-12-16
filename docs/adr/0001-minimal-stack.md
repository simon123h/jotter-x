# ADR 0001: Minimal Stack and Zero-Database Storage

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

`jotter-tiny` needs to manage a Jotter-compatible Markdown vault with a minimal dependency footprint, easy auditability, and Node.js 20 compatibility.

## Decision

1. **Backend:** Use Python 3.10+ stdlib `http.server` (`ThreadingHTTPServer`) with `pyyaml` as the sole external dependency.
2. **Storage:** Read and write `<vault>/<project>/<task>.md` files directly on request without an SQLite index (`tasks.db`) or background file watcher.
3. **Frontend:** Use Vue 3 (Composition API), TypeScript, Vite (Node 20-compatible), Pinia, Vue Router, `lucide-vue-next`, and `@vueuse/core`, avoiding heavy UI component libraries and Markdown/editor packages.

## Consequences

- **Positive:** Very small dependency tree, fast setup, and zero index-sync bugs.
- **Negative:** No full-text SQLite indexing or live reload on external file edits; acceptable for personal vaults.
