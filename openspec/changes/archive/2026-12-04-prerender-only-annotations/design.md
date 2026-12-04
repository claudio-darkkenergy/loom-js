# Design

## Context

`devtoolsPlugin` annotates in `onLoad`. It appends `nameComponent(...)` and `sourceComponent(...)` calls to every module that declares a top-level component, whenever `@loom-js/core/devtools` resolves. The client entry, the style entries, the prerender entry and (when built) the islands entry are all entries of one esbuild build with `splitting: true`. Sharing that build keeps the prerender bundle's css-module class names and its core instance identical to the shipped app's.

Who reads what:

```
source keys  ─► render-islands (prerender bundle, handler)   ✗ browser
names        ─► hole/island ids, report lines (prerender)    ✓ browser only via devtools
```

Two experiments with the repo's esbuild settled what is possible (scratchpad, `bundle + splitting + esm + minify`):

1. **esbuild splits at module granularity, not by statement.** An `export function __annotate()` appended to a shared module and imported only by the prerender entry still lands in the shared chunk the client loads. So annotations cannot live inside modules the client shares.
2. **Minified css-module names depend on the build graph.** The same two `.module.css` files imported in a different order get different short names. So a separate prerender build would drift from the client's class names.

## Goals / Non-Goals

**Goals:**

- Client output (app entry, chunks, islands entry) carries no annotation calls: no source keys, and no names unless devtools is wired. The islands entry's registry still keys each island importer by its source key, since the served island comments carry it; that is one string per island component, only on island pages.
- The prerender bundle keeps names for every top-level component binding and source keys for every exported one.
- css-module class names and the core instance stay identical between the prerender bundle and the client.
- The client output is exactly what an unannotated build emits.

**Non-Goals:**

- Changing what names or source keys are, or how core reports them.
- Shrinking the prerender bundle. It is build-time only.
- Removing the islands rebuild. It still adds the islands entry to the client build.

## Decisions

### D1: A second production build for the prerender bundle

After every production client build, `bundlePrerender` runs esbuild again with the client build's exact options and entries (the prerender entry and, when built, the islands entry), plus `sourceKeys` on the annotation plugin. It writes to a scratch directory, then copies the prerender entry's closure (static and dynamic imports) into `outDir`, over the client build's `static/js/prerender.js`. The client build runs without annotations.

```
client build    ─► outDir                (no annotations; shells, css, chunks)
prerender build ─► scratch ─► closure of static/js/prerender.js ─► outDir (overwrites)
```

Both builds have the same entries and the same css graph, so the mangle pool names css-module classes the same way. Appended annotation calls are JS only and don't change css import order. The islands rebuild runs both builds with the same islands entry. Copied chunks carry content hashes, so they sit beside the client's chunks; a file with the same name has the same content.

Measured on the docs app: client JS stays at 24 files and drops from 70,177 to 68,817 B gzip, with zero source keys. The HTML of every shell is identical after hash normalization, and the extra build takes about 90 ms.

Alternatives rejected:

- **Namespaced prerender copies in one build (this design's first version):** the prerender entry imported its own copies of app source modules. Each lazy page then existed twice, so modules used by one page moved into new shared chunks (24 → 30 client files on the docs app), and html-split lost a route stylesheet. Copying packages too still gave 28 files, because the css-module stubs stay shared.
- **Short hashed source keys, still in the client:** the client keeps an annotation call per component, which also pins every exported component in the bundle, and the manifest would need a hash → path map.
- **A separate prerender build with its own entries:** minified css-module names depend on the build graph (experiment 2), so they'd drift.

### D2: Client annotation follows devtools only

With devtools wired, the client build names components, labels activities and registers the loader on the SPA entry, as before. It never adds source keys. Without devtools wired, client modules load untouched. This restores the `build-tool-config` requirement that the islands change broke.

### D3: Development stays one build

`loom dev` and development `loom build` run a single build, annotated only when devtools is wired. Development renders pass `{ holes: false, islands: false }`, so nothing there reads source keys, and ids fall back to explicit names.

## Risks / Trade-offs

- **Build time:** one more esbuild build per production client build, about 90 ms on the docs app. An islands rebuild doubles that again.
- **Divergence between the two builds:** a user `esbuild` hook that isn't deterministic would make the builds differ. The css parity test catches class-name drift in the fixtures.
- **Leftover files:** chunks that only the client build's unannotated prerender entry used stay in `outDir`. The docs app has none; elsewhere they are build-time files nothing references.
