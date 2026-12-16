# jotter-tiny

A minimal, local-first Kanban web UI for managing a Jotter-compatible Markdown vault.

## Overview

- **Backend:** Lightweight Python HTTP API that reads and writes `<vault>/<project>/<task>.md` files directly (no database or background sync).
- **Frontend:** Vue 3 + Vite + TypeScript single-page app.
- **Format:** Compatible with Jotter Vault Format v1 (preserves unknown frontmatter keys).

## Requirements

- Python 3.10+
- Node.js 20+

## Documentation

- [Application Specification](docs/specs/spec.md)
