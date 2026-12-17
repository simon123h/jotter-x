# 0003: Persisted Vault and Project Settings vs. `localStorage`

- **Status**: Accepted
- **Date**: 2026-12-17

## Context

Browser `localStorage` is tied to a single browser profile and origin, so settings like project order or per-project done-task retention (`purge_days`) are lost when switching browsers or machines.

## Decision

Persist vault-wide and project-level settings in the vault itself (e.g. project order and `purge_days` in project `index.md` / vault config) rather than `localStorage`, while keeping purely UI-local preferences (like theme/language) in `localStorage`.

## Consequences

- **Positive**: Important organizational state travels with the vault (and Git) across browsers and machines.
- **Negative**: Slightly more backend API surface than `localStorage`-only settings.
