# Notes

## Report lines

Before (main):

```
/ → static (reads no visit input or resources) hydrate: app (root PageLayout: mounted, unmounted)
/benchmarks → static (no change sources) hydrate: app (root PageLayout: mounted, unmounted)
/docs/routing → static (no change sources) hydrate: app (root PageLayout: mounted, unmounted)
```

Spike (PageLayout hooks removed, layoutState effect in a child):

```
/ → … hydrate: app (root PageLayout: lift from PinkGridHeader: prop `slots` is not plain JSON)
/benchmarks → … hydrate: app (root PageLayout: lift from <div>: no source key (not an exported top-level component))
/docs/routing → … hydrate: app (root PageLayout: lift from DocsLayout: no source key (not an exported top-level component))
```

Auto mode after the shell work:

```
/ → static (reads no visit input or resources) hydrate: islands (SiteHeader-0, DocsSearchHost-0, RouteButton-0) (3 island(s), static root), boot JS 36.6 KB vs app 37.1 KB
/benchmarks → static (no change sources) hydrate: islands (SiteHeader-0, DocsSearchHost-0) (2 island(s), static root), boot JS 36.4 KB vs app 37.1 KB
/docs/routing → static (no change sources) hydrate: app (root PageLayout: lift from DocsLayout: no source key (not an exported top-level component)), boot JS 37.1 KB vs app 37.1 KB
```

Final (`render.hydrate.mode: 'app'`): all 26 routes `hydrate: app (explicit)`, no islands entry.

## Measurements

Headless Chrome, 4× CPU throttling, median of 5 loads from a static server; script and task time from CDP `Performance.getMetrics`.

| Route             | Mode    | Boot JS (gzip)                           | Script | All tasks |
| ----------------- | ------- | ---------------------------------------- | ------ | --------- |
| `/`               | app     | 37.1 KB app entry closure                | 44 ms  | 150 ms    |
| `/`               | islands | 36.6 KB                                  | 11 ms  | 131 ms    |
| `/benchmarks`     | app     | 37.1 KB                                  | 42 ms  | 188 ms    |
| `/benchmarks`     | islands | 36.4 KB                                  | 10 ms  | 152 ms    |
| `/docs/routing`   | app     | 37.1 KB + route chunk (47.9 KB scripted) | 55 ms  | 361 ms    |
| `/docs/hydration` | app     | 47.9 KB scripted                         | 55 ms  | 318 ms    |

Islands boot breakdown on `/`: entry and core chunk 24.3 KB (core 23.4 KB), `SiteHeader` 13.1 KB (Pink button and nav 6.7 KB), `DocsSearchHost` 4.3 KB, `RouteButton` 7.0 KB, overlapping.

Final shells: 12 scripts (was 13), 45.7–47.9 KB gzip, same as before.

## Dropped scope

- **Docs topic restructure** (static topic body; side nav, TOC, code blocks and pagination as islands): the ceiling was 55 ms of script per topic at 4× CPU, against a data-flow restructure, Prism on every topic with code, code text serialized twice, and losing SPA navigation in production.
- **The ≤ 50% byte gate**: unattainable in this app, since the core chunk alone is 62% of the app entry.
- **Prefetching**: nothing to prefetch with `app` hydration.

## Browser check

Production build, static server: CTA and header links navigate client-side, Cmd/Ctrl+K and the trigger open search, benchmark results render after hydration and on SPA navigation, and the benchmarks title follows navigation. Topic titles stay at the section title without the local API, the same as the baseline build.
