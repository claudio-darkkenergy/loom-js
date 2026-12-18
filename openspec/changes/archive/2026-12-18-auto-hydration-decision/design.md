# Design

## Context

A production build with `prerender` runs like this today (`src/build.ts`, `src/prerender.ts`):

```
bundleClient()                      app-only client + prerender bundle
  └─ renderRoutes(planIslands)      probe: which routes' roots aren't interactive
       └─ sources? ──no──▶ done (app everywhere)
            │yes
            ▼
bundleClient(islandsEntry)          wipes outDir, rebuilds with the islands entry
  └─ renderRoutes()                 final render; report has boot JS per route
```

`readIslandsFiles` already reads the output's static-import closures and gzips them: the islands entry's closure (`boot`), each island's chunks, the app entry's closure and each route's page chunk (`appRouteOf`). It returns `undefined` when there's no islands entry, so the first build is never measured. The first build is exactly the app-only baseline the decision needs, and it's wiped by the rebuild.

## Goals / Non-Goals

**Goals:**

- `auto` keeps islands only when the three conditions hold, measured from this build's output, with no browser and no timing.
- The report says what was decided and why, with figures; the manifest records it.
- Builds stay deterministic: the same sources give the same decision.

**Non-Goals:**

- Per-route decisions: dropping only the island routes that don't pay off. The decision is per build. A route-level pass would need another rebuild per round; it can follow if whole-build decisions prove too coarse.
- Timing navigations in a headless browser during the build.
- Traffic weighting (which routes readers actually land on).
- Changing how esbuild chunks shared modules, which is the cause of the app-route overhead.

## Decisions

### D1: Lives in `@loom-js/build`, not a new package

The checks need the app-only output before the rebuild wipes it and the islands output after. Only the build holds both, and the closure and gzip reading is already in `islands-files.ts`. A separate bundle-analysis package would need the build to export its intermediate outputs as API for a single consumer. New module: `src/hydration-decision.ts`, pure functions over measured sizes, so the rules are unit-tested without building.

### D2: Measure the first build before the rebuild

`readIslandsFiles` splits into `readBuildFiles(outDir)` (app closure, page chunks, gzip; works with or without an islands entry) and the islands parts on top. `prerender` reads the first build's per-route app bytes, A₀(route) = gzip of every module script the route's shell loads, with static imports, right after the probe and before the rebuild. Only numbers are kept, not files. The shell is the source because app-only shells aren't pruned: on the docs app each topic also scripts a 0.6 KB chunk the app never imports, and leaving it out overstated the islands build's growth.

### D3: The three checks

Once the islands build is bundled, with the probe's islands per route, A₁(route) the same figure in the islands build, B(route) the route's boot bytes and `boot` the islands entry closure:

1. **Islands load less JS on island routes:** for every route `auto` chose islands for, B(route) < A₀(route).
2. **App routes get no heavier:** for every route that hydrates as `app`, A₁(route) ≤ A₀(route). Strict, no tolerance: the rule says "no heavier", and the report shows how close a build came.
3. **The upgrade is no slower than an in-app navigation:** checked only with `navigation: 'upgrade'`. If the build picks `app`, the same first click is an SPA navigation that fetches the target's page chunk and resources, as the upgrade does. The upgrade's only extra work is fetching the app JS the island page didn't load at boot: U(R) = gzip(app closure − R's boot files), for every island route R with islands. Intent preload starts that fetch on hover or touch, so the upgrade is no slower when U(R) loads before the click. The check is U(R) ≤ `render.hydrate.upgradeBudgetKb` (default 20 KB gzip, about what slow 4G, at roughly 200 KB/s with a 150 ms round trip, loads in a typical hover-to-click lead). An island route with no islands ships no script, so it never upgrades and isn't counted. Byte totals can't stand in for this check. B(R) + U(R) is the union of both builds' files and always exceeds A₀(R) by the islands-only code. A document load of the (app) target fetches the same uncached app JS plus HTML, so the upgrade always wins on bytes.

    With `navigation: 'document'` there's no upgrade, and condition 3 holds trivially.

Any failed check gives `app` for the build, naming the check and the worst route with its figures.

### D4: Fallback rebuilds rather than restoring the first build

On a failed decision, `build.ts` calls `bundleClient` again, with an islands entry for explicitly pinned islands sources only (none in the usual case), and the routes render again with every `auto`-chosen route as `app`. The fallback is a third client build, but only for builds where islands were found and rejected. The decision comes before the routes render again, so a rejected build renders twice, like an accepted one. The alternative, moving the first build's `outDir` aside and restoring it, saves that build but has to undo shells the probe render wrote and keep two output trees in sync with the prerender bundle. Rebuilding reuses the existing path and is correct by construction.

### D5: Explicit choices bypass the decision

`mode: 'app'` builds no islands entry (unchanged). `mode: 'islands'` and `hydrate.routes` pins are kept whatever the checks say; the checks run only over routes `auto` chose. Routes pinned to islands count as island routes for `boot`, so app routes are still compared against a build that has that islands entry.

### D6: Report and manifest

One line after the route lines:

```
> hydrate: app (auto: app routes load more JS in an islands build: /docs/a 44.7 KB → 45.7 KB; 1 of 3 checks failed)
> hydrate: islands (auto: island routes load less JS (closest: / 35.6 KB vs 42.5 KB); no app routes; /'s first upgrade fetches 12.4 KB of app JS, within the 20.0 KB budget)
```

The manifest gains a top-level `hydrate: { mode, source, checks: [{ name, passed, route?, figures }] }`. Route lines keep their per-route boot JS; a route that fell back says `app (islands rejected, see the hydrate line)`. `loom prerender` against an existing build reads `hydrate` from the manifest and reports the same decision.

## Risks / Trade-offs

- **`auto` will rarely pick islands for mixed apps.** Both measured apps fail condition 2: the islands fixture's `/app` grows 18.63 → 19.92 KB and docs topics grow 1.0 KB, from finer shared chunks. This is the rule as stated, applied faithfully; the report's figures show how close a build came. The islands fixture keeps its island-mechanics tests by pinning islands with `hydrate.routes`.
- **Condition 3 compares the upgrade to an in-app navigation, not to a document load.** The docs app's own measurements put both navigations about 900 ms behind a document load (1094 ms upgrade, 1109 ms SPA, about 170 ms document), because both fetch the target's data. Comparing against a document load would reject islands for a cost that app mode pays too, so the check counts only what the upgrade adds. Whether SPA navigation itself should give way to document loads is a separate question, not this decision's.
- **The upgrade budget is a network model, not a measurement.** Slow 4G and a hover lead are assumptions; an audience on fast connections or touch devices (shorter lead) is served worse or better than the default. `upgradeBudgetKb` lets an app set its own. The docs app's measured upgrade (1094 ms against 1109 ms for SPA navigation) shows intent preload finishing in time, which is the behavior the budget stands for.
- **Build time:** finding islands costs a second render of every route, whether they are kept or rejected; a rejection adds a third bundle. On the docs app (26 routes, median of 3) the build goes from 10.5 s with `mode: 'app'` to 24.1 s. Bundling is about 0.3 s a pass; the rest is the second render.
- **A rejection covers pages with nothing interactive.** They shipped no JS as islands and load the app after a rejection.
- **Bytes are a proxy for time.** Conditions 1 and 2 count gzip bytes, not parse or execution time. That matches how the hand measurements were judged (boot JS per route), and keeps builds deterministic.
