# Notes — component-holes

## Core bundle (task 1.6)

A `hydrate` app that follows the documented boot (`primeResources`, then `hydrate`), with `component`, `activity`, `resource` and `createRoutes`, bundled with esbuild (minify, gzip -9):

| Source             | gzip     |
| ------------------ | -------- |
| before this change | 18,535 B |
| after this change  | 18,953 B |

+418 B, all of it the stitching path (`lib/stitch-holes.ts`): finding include markers, fetching fragments, swapping ranges and priming hole state. `hydrate` references it unconditionally, so it ships whether or not a page has holes. Without `primeResources` already in the app the delta is +722 B, because stitching primes through it. Boundary resolution and marking (`lib/render-holes.ts`) are server-only and never reach the browser bundle.

## Test harness

Browsers drop a `cookie` header set on a `Request`, so browser-lane specs pass `renderPage` a plain `{ url, headers: { get } }` request. This also made one `auto-render-selection` cookie test pass without testing anything; it now asserts the cookie was read.

## Docs app (task 3.1)

`apps/loom` production build after this change: no holes, every route `static (auto)`, no handler. All 29 HTML files match a build of the pre-change tree (a worktree at `HEAD`) once content-hashed chunk names are normalized. The entry now forwards the build's `options` to `renderPage`.
