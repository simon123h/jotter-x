# 0004: Unminified App Chunk with Minified Vendor Chunk

- **Status**: Accepted
- **Date**: 2026-12-17

## Context

`my-tasks` is a local-first app where auditability of the compiled JavaScript is valued over shaving a few kilobytes on localhost. However, bundling Vue 3, Pinia, Vue Router, `@vueuse/core`, and `lucide-vue-next` unminified into a single file produces ~12,400 lines (~418 KB).

## Decision

Split third-party dependencies into a separate `vendor` chunk via `manualChunks` in `vite.config.ts`, and minify only the `vendor` chunk via a custom `renderChunk` plugin (`esbuild.transform`), leaving the app chunk (`index-*.js`) unminified.

## Consequences

- **Positive**: App code (`index-*.js`, ~121 KB / ~24 KB gzip) remains readable and auditable; vendor code (`vendor-*.js`, ~156 KB / ~48 KB gzip) is compact and cached separately across app updates.
- **Negative**: Relies on a small custom Vite plugin hook in `vite.config.ts`.
