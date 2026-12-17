# 0002: In-Memory `mtime` Cache Instead of SQLite

- **Status**: Accepted
- **Date**: 2026-12-17

## Context

Full Jotter maintains a SQLite (`tasks.db`) index of the vault's Markdown files. For `my-tasks` (a minimal, single-user/local-first replacement), maintaining a database schema, migrations, and index-sync logic adds complexity, while reading 1,000+ Markdown files on every request without caching is slow.

## Decision

Use an in-memory dictionary keyed by file path and `mtime` (modification time) in the Python backend, populated at startup and refreshed on demand when a file's `mtime` changes.

## Consequences

- **Positive**: Zero database dependencies, no schema migrations, and fast reads after startup.
- **Negative**: Single-process assumption (no multi-process shared index), and bulk-touching files (e.g. `touch *`) invalidates the cache and triggers a re-parse.
