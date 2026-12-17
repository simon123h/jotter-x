# 0005: Simplified `quickAdd` NLP Without Inline Highlighting

- **Status**: Accepted
- **Date**: 2026-12-17

## Context

Full Jotter's `@jotter/title-parser` is ~600 lines with localized relative-date grammar and an inline-highlighted overlay editor supporting click/backspace-to-ignore. Replicating that in `my-tasks` would add significant frontend complexity.

## Decision

Implement a lightweight `parseQuickAdd` utility (`<100` lines) supporting `#tag`, `p0`–`p4` (matching full Jotter's priority mapping), `/bucket`, simple dates (`today`, `heu`, `tomorrow`, `mor`, `next week`, weekdays, `DD.MM.`, `YYYY-MM-DD`), and `!` / `until` / `bis` for due dates. Instead of inline highlighting, render detected tokens as removable pills under the title input in `TaskModal.vue` so users can click `×` to keep a token as plain text.

## Consequences

- **Positive**: Keeps the title input a standard `<input>` with zero overlay/cursor-sync complexity while still giving clear visual feedback and opt-out per token.
- **Negative**: Complex relative-date phrases (e.g. `in 3 days`, `KW 51`) and backspace-to-ignore are not supported.
