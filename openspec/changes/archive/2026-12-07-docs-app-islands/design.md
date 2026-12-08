# Design

## Context

Before this change, every route reported `hydrate: app (root PageLayout: mounted, unmounted)`. A spike build with `PageLayout`'s hooks removed still hydrated every route as `app`, through lifts to the root:

```
/            lift from PinkGridHeader: prop `slots` is not plain JSON   (SearchTrigger sits in a slot)
/benchmarks  lift from <div>: no source key                             (results subscribed to a shared activity)
/docs/*      lift from DocsLayout: no source key                        (route watchers, shared activities)
```

## Goals / Non-Goals

**Goals:**

- The docs app's root carries no signals, and its shell's interactive parts are valid islands.
- Measure what islands would buy, choose the hydration mode on those numbers, and say so in config and docs.
- The hydration topic shows the real before/after, when islands pay off, and the limitations.

**Non-Goals:**

- The docs topic restructure (static topic body, side-nav/TOC/code-block islands). Dropped on the measurements (D6).
- Prefetching for document navigation. With `app` hydration there is none to prefetch.
- Core or build changes.

## Decisions

### D1: The root carries no signals

- `useSearchShortcut` moves into `DocsSearchHost`, which owns the dialog it opens.
- Title syncing becomes `syncDocumentTitle()`, started by the app boot's `onAppMounted`. It lives as long as the page; the layout never unmounted anyway. An island page never runs the app boot, so it keeps its served title. A component would have hydrated on island pages and reset the title from data they don't load.
- The `layoutState` effect moves into `SiteHeader` (D2).

### D2: `SiteHeader` is an exported island with no props

It renders `PinkGridHeader` with the brand cluster, top nav and `SearchTrigger`. With empty props, the slots' non-JSON values and `PinkTopNav`'s `onClick: route` stay inside the island. Its CSS moves into a module beside it.

### D3: The search host renders a box

`DocsSearchHost` rendered nothing until the first open, and the boundary walk skips instances that render nothing. A `<div>` gives it a range, so its shortcut and dialog can hydrate on an island page.

### D4: `RouteButton` binds `route` itself

The hero CTA passed `onClick: route` into `PinkButtonsList`'s items, and that function prop lifted the boundary to the root. `RouteButton({ children, href, isBig })` has plain-JSON props and binds `route` inside, and `HeroBanner` renders its CTAs through it.

### D5: Benchmark results are owned data

`benchResults` was a module activity driven by `useBenchResults`, so the results view was interactive. Now `createBenchResults()` makes the activity, and the exported `BenchResultsView` owns one (`own`, then `update(null)` from `onCreated`). Nothing outside updates it, so it's static. The resource key is unchanged, so the dehydrated state and `validate` hook keep working.

### D6: The measured decision: `app`

The auto-mode build after D1–D5, measured with headless Chrome at 4× CPU, median of 5:

| Route           | Mode         | Boot JS (gzip)          | Main-thread script | All tasks |
| --------------- | ------------ | ----------------------- | ------------------ | --------- |
| `/`             | app (before) | 37.1 KB app entry       | 44 ms              | 150 ms    |
| `/`             | islands      | 36.6 KB                 | 11 ms              | 131 ms    |
| `/benchmarks`   | app (before) | 37.1 KB                 | 42 ms              | 188 ms    |
| `/benchmarks`   | islands      | 36.4 KB                 | 10 ms              | 152 ms    |
| `/docs/routing` | app          | 37.1 KB (+ route chunk) | 55 ms              | 361 ms    |

- **No byte saving.** The islands boot alone is 24.3 KB, almost all of it the core chunk every island needs. The header island adds Pink's button and nav (13.1 KB), so island pages load about what the app entry loads.
- **The CPU win is real but small:** about 30 ms of script at 4× CPU on these pages. On topics, the ceiling is their 55 ms of script. Most of the main thread goes to layout and paint of 70–100 KB of HTML, which islands don't change.
- **Finishing topics would cost** a data-flow restructure, Prism loading on every topic with code, each code block's text serialized twice, and SPA navigation in production.

So `render: { hydrate: { mode: 'app' } }`, with the reason in a comment. The shell work stays: it's cleaner, and the app can switch modes when a core change (a lighter islands runtime, or upgrade-on-navigation) shifts the numbers.

### D7: The docs tell this story

The hydration topic's islands section gains:

- **"From app to islands":** `PageLayout` before (hooks, effect) and after (`SiteHeader`, search host, boot-started title), with the report lines from the before build and the auto-mode build, plus the two lift fixes (`RouteButton`, owned benchmark data).
- **"When islands pay off":** the table's numbers in prose, and the rule of thumb they suggest. Islands win when the page is large and mostly static and its interactive parts are small next to the app. They don't when every island needs most of the runtime anyway.
- **"Limitations":**
    - build-time discovery;
    - document navigation;
    - plain-JSON props and lifting;
    - source keys only for exported top-level components;
    - instances that render nothing are skipped;
    - production-only selection;
    - the core chunk every island page loads;
    - state trimmed to what islands read;
    - props serialized beside their markup.

## Risks / Trade-offs

- **Staying `app`** keeps today's costs (about 30–55 ms of script per page load at 4× CPU), in exchange for SPA navigation and no restructure. The config comment and the docs record why, so the choice gets revisited when core changes.
- **Title syncing from the boot** has no teardown. The page owns it for its lifetime, exactly as the never-unmounted layout did.
