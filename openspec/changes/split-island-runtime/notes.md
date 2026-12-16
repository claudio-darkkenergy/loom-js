# Notes

## 1.1 Spike (Dec 14)

The islands fixture built in `auto` and in `app` mode. For each route: every script the shell loads plus its static imports, gzip per file.

| Core build                         | `/app` in `app` mode | `/app` in `auto` | Island runtime on `/app` |
| ---------------------------------- | -------------------- | ---------------- | ------------------------ |
| as shipped                         | 18.58 KB (2)         | 20.95 KB (8)     | yes                      |
| terser `join_vars`/`sequences` off | —                    | 20.96 KB (8)     | yes                      |
| ES output per module               | —                    | 20.75 KB (8)     | yes                      |
| `hydrateIslands` on `./islands`    | 18.63 KB (2)         | 19.92 KB (8)     | no                       |

- **Not the joined declarations.** esbuild assigns chunks per file, not per statement, so the terser options change nothing.
- **The barrel.** A plain esbuild build with two entries confirmed it: when an entry imports `@loom-js/core`, every module the barrel re-exports counts as reached from that entry, used or not. With `hydrateIslands` re-exported from the main entry, the app entry reaches the island runtime and it lands in the shared chunk. Per-module output can't fix that while the barrel re-exports it.
- **Fix:** `hydrateIslands` moves to its own entry, `@loom-js/core/islands`, which only the generated islands entry imports. `/app` in `auto` then carries no island runtime. The remaining 1.3 KB gzip (1.4 KB raw) is import/export glue between the 7 chunks the app shares with islands, not core code.

## 4.1 Docs app (Dec 14)

Same method as `upgrade-on-navigation` 4.2, with this change's core.

| Route             | app: boot JS | app: script ms | auto: boot JS | auto: script ms |
| ----------------- | ------------ | -------------- | ------------- | --------------- |
| `/`               | 42.5 KB (12) | 38             | 35.6 KB (14)  | 12              |
| `/benchmarks`     | 44.1 KB (12) | 38             | 35.3 KB (12)  | 11              |
| `/docs/routing`   | 54.9 KB (18) | 49             | 55.9 KB (21)  | 50              |
| `/docs/hydration` | 54.9 KB (18) | 52             | 55.9 KB (21)  | 50              |

Docs topics went from 2.1 KB to 1.0 KB more in `auto`; what's left is chunk glue.

The "Get started" CTA on `/` through to the Getting Started h1: 1109 ms in `app` (SPA navigation), 1094 ms in `auto` (upgrade), no document loads, no errors. Both wait on the topic's data. A document load of the topic shows its prerendered h1 at DOMContentLoaded in about 170 ms.

Decision: keep `app`. Topics still load more JS in an islands build, and neither navigation matches a document load. The upgrade now matches SPA navigation, though, so the document-load comparison judges the data fetch more than the upgrade.
