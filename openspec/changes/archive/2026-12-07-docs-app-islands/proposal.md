# Proposal

## Why

Every docs-app route hydrated the whole app: `hydrate: app (root PageLayout: mounted, unmounted)`. The question was whether islands would make the docs site cheaper. Answering it took two steps:

- **Make the app able to hydrate as islands.** Moving `PageLayout`'s mount hooks out wasn't enough. A spike build still hydrated every route as `app`, because lifts reached the root (header slots that aren't JSON, a CTA passing `route` down as a prop, and benchmark results rendered from a shared activity).
- **Measure.** With the shell fixed, `/` and `/benchmarks` hydrated as islands. Boot JS barely moved (36.6 KB vs 37.1 KB for the app), because every island needs the 23.4 KB core chunk. Main-thread script time dropped from 42–44 ms to 10–11 ms at 4× CPU. Docs topics would gain at most their 55 ms of script out of 361 ms of main-thread work, most of which is layout and paint. They would also pay with a topic restructure, code-block text serialized twice, and losing SPA navigation in production.

So the docs app keeps `app` hydration by an explicit, measured choice. The shell work stays, because it makes the app islands-ready and is cleaner code. The docs walkthrough uses this real before/after, including why the result was `app`. The hydration topic also gets a Limitations section, since it never collected them in one place.

## What Changes

- **Root signals out of `PageLayout`:**
    - The search host owns the Cmd/Ctrl+K shortcut.
    - Document-title syncing moves into the app boot (`onAppMounted`), so island pages, which never run the app boot, keep their served titles.
    - The `layoutState` effect moves into the new header.
- **An exported `SiteHeader`** with no props, holding the brand cluster, top nav and search trigger.
- **The search host renders a box**, so it has a range to hydrate even before search first opens.
- **An exported `RouteButton`** with plain-JSON props that binds `route` itself. The hero CTAs use it instead of passing `route` down as a prop.
- **The benchmark results** render from data an exported `BenchResultsView` owns, replacing the shared module activity and its hook.
- **`render: { hydrate: { mode: 'app' } }`** in `loom.config.ts`, with the measured reason in a comment.
- **Docs:**
    - The hydration topic gains "From app to islands": the `PageLayout` before/after and its report lines, plus the lift fixes (a function prop, shared-activity data).
    - It also gains "When islands pay off": the measured numbers, and why this app chose `app`.
    - A "Limitations" section lists every known limit with its remedy.
    - The build-tool topic links to all of it.

## Capabilities

### New Capabilities

- `app-island-hydration`: the docs app's root carries no interactivity signals, and its hydration mode is an explicit choice backed by recorded measurements.

### Modified Capabilities

- `docs-content-coverage`: adds a requirement that the islands docs show a before/after, when islands pay off, and their limitations.

## Impact

- `apps/loom/src/app`:
    - New `components/site-header`, `components/navigation/route-button` and `logic/document-title.ts`.
    - Changes to `pages/layout.ts`, `pages/styles.module.css`, `components/search/DocsSearchHost.ts`, `components/containers/hero-banner`, `pages/index.ts`, `pages/benchmarks/index.ts`, `logic/activity/bench-results.ts` and `bootstrap.ts`.
    - Removed: `logic/hooks/use-bench-results.ts` and `use-document-title.ts`.
- `apps/loom/loom.config.ts`: `render.hydrate.mode: 'app'`.
- `docs/topics/11-hydration.md`, `15-build-tool.md`, `docs/content-map.md`, pushed and published to Contentful.
- No package changes.
- Follow-ups noted, not proposed here:
    - island pages that upgrade to the app on first navigation;
    - a lighter core path for islands (the core chunk sets the floor for every island page).
