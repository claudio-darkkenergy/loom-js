# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repo shape

pnpm + turborepo monorepo published under the `@loom-js/*` scope. Workspaces are defined in `pnpm-workspace.yaml`:

- `packages/*` — published framework packages (`core`, `pink`, `highlight` — syntax highlighting inverted out of the UI libraries: Prism adapter + token vocabulary + `codeTokenizer()` lazy-import activity; UI libraries take a `tokenize` activity, never the tokenizer dependency; `build` — the loom build tool, `loom build` / `loom dev` / `loom prerender` / `loom serve` over `loom.config.ts`; `esbuild-plugin-html-split` — the shell-per-route esbuild plugin under it; `adapter-vercel` — deploys a build to Vercel; `devtools` — the inspector HUD + in-page backend, loaded on demand by core's `loom.devtools` switch; `create` — the `npm create @loom-js` scaffolder: zero-dependency CLI, template layers, registries for UI kits / task runners / formatters).
- `lib/*` — internal utilities (`utils`, `contentful`, `storybook`, `typescript-config`, plus untracked `codegen`, `monitor`, `open-ai`).
- `apps/*` — runnable apps: `apps/loom` and `apps/sandbox`, plus `apps/examples/*` (private single-purpose demos; `@loom-js/example-pink-tailwind` is pink restyled with Tailwind v4 via the Tailwind CLI + `loom build`, with a puppeteer cascade test in `test-ci`), plus `apps/bench` (`@loom-js/bench`, private): the framework benchmarks — one bench app per framework (loom, react, vue, svelte, solid, vanilla), a puppeteer runner, and `results/latest.json` (gitignored turbo output) that the loom app's `/benchmarks` page renders. **Note:** `apps/docs` is explicitly excluded from the pnpm workspace (`!apps/docs`). It still exists on disk and has a `package.json`; it is not installed or built by `pnpm install` / `turbo`.
- `services` — Vercel serverless functions (under `services/api/`). Served via `vercel dev`.
- `packages/ui-kit` is also excluded.

Engines: Node ≥ 20, pnpm ≥ 9. The committed package manager is pnpm@12.4.1. Releases use changesets; the `main` branch publishes to npm via `.github/workflows/publish-packages.yml`.

## Common commands

Run from the repo root unless stated otherwise.

| Command                                   | What it does                                                                                                                                                               |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                            | Install all workspaces.                                                                                                                                                    |
| `pnpm dev`                                | Starts the API (`vercel dev -p 2000`) **and** `turbo dev` for all apps in parallel, with `.env.local` loaded via dotenvx. This is the standard dev entry point.            |
| `pnpm api`                                | Just the API: `vercel dev -p 2000`.                                                                                                                                        |
| `pnpm build`                              | `turbo build` — builds apps. Depends on `^build` and `^build-package` (so packages compile first).                                                                         |
| `pnpm build-packages`                     | `turbo build-package` only — compiles publishable packages to `dist/`.                                                                                                     |
| `pnpm storybook`                          | `turbo storybook` — runs Storybook for `@loom-js/pink` (port 6006).                                                                                                        |
| `pnpm bench`                              | `turbo run bench` — measures every framework in headless Chrome and writes `apps/bench/results/latest.json`. Cached: reruns only when a framework version or core changes. |
| `pnpm bench:update`                       | Bumps react/vue/svelte/solid (+ their esbuild plugins) to latest in `apps/bench`; commit the manifest + lockfile and the next build remeasures.                            |
| `pnpm changeset`                          | Add a changeset describing a release.                                                                                                                                      |
| `pnpm status-packages`                    | `changeset status` — preview pending releases.                                                                                                                             |
| `pnpm publish-packages`                   | Build packages + version + `changeset publish`. CI runs this on push to `main`.                                                                                            |
| `pnpm clean`                              | Recursively delete every `node_modules/` in the tree.                                                                                                                      |
| `pnpm outdated-deps` / `pnpm update-deps` | Recursive interactive dependency check / update.                                                                                                                           |

### Filtering to a workspace

Use `pnpm -F <workspace-name> <command>`. Workspace names are the `name` from each `package.json` (e.g. `@loom-js/core`, `@loom-js/loom`, `@loom-js/pink`). Examples:

- `pnpm -F @loom-js/core build-package`
- `pnpm -F @loom-js/loom dev`
- `pnpm -F @loom-js/pink storybook`
- `pnpm -F @loom-js/<pkg> type-check` — every package exposes `type-check` (just `tsc --noEmit`). Pink's `tsconfig.json` is a solution file: `tsconfig.lib.json` covers `src` (and feeds rollup), `tsconfig.node.json` covers `rollup.config.ts` + `.storybook` with Bundler resolution; its `type-check` runs both.

### Tests

The framework tests live in `packages/core` and use `@web/test-runner` + puppeteer; `@loom-js/build`, `@loom-js/contentful`, `@loom-js/loom`, `@loom-js/example-pink-tailwind`, `@loom-js/services`, `@loom-js/adapter-vercel` and `@loom-js/create` carry `node --test` suites (`test-ci` in each). Create's scaffolds every choice combination and builds it against the workspace packages; run it as `pnpm turbo run test-ci --filter=@loom-js/create` so those packages are built first, and refresh its rendered-file snapshots with `node --test --test-update-snapshots tests/scaffold.test.mjs`.

- `pnpm -F @loom-js/core test-ci` — single run.
- `pnpm -F @loom-js/core test-dev` — watch mode.
- `pnpm -F @loom-js/core test-debug` — watch + browser debug.
- `pnpm -F @loom-js/core type-check-tests` — `tsc -p tests/tsconfig.json`. wtr's esbuild only _transpiles_, so this script is the only thing that type-checks `tests/**`; run it alongside `type-check`.
- Specs are under `packages/core/tests/**/*.spec.ts`. Run a single spec by passing `--group` or a file glob to `wtr` (edit `web-test-runner.config.mjs` `files` or pass via CLI).
- `packages/core/tests/tsconfig.json` is the single test config — it feeds both `tsserver` (so `describe`/`it` resolve in the editor) and wtr's esbuild transform. Note `tsserver` only auto-loads files literally named `tsconfig.json`, which is why it lives at that path.

### App build patterns

The prerender phase also writes `llms.txt` (topic index) and `llms-full.txt` (every topic as markdown) into the build, serialized from the same Contentful entries the pages render (`documentToMarkdown` in `@loom-js/contentful`, assembled by `project/client/llms-text.mts`). `@loom-js/core`'s `build-package` writes its own `llms-full.txt` from `docs/topics/` (`packages/core/scripts/build-llms-text.mjs`), so the published package documents its own version. Both have `node --test` suites: `pnpm -F @loom-js/contentful -F @loom-js/loom test-ci`.

`apps/loom` builds with **`@loom-js/build`** — `loom build` / `loom dev` read `apps/loom/loom.config.ts` (`defineConfig`): entry, styles, routes (`/`, `/docs`), defines, `publicDir`/`copy`, the `html` layering (title, head, body class) and the `prerender` hooks. The tool wipes and emits to `build/` (override with `--outDir` / `LOOM_BUILD_DIR` for an isolated build — a running dev server rebuilds `build/` on source changes and will race a prod build there); dev serves on port 9092 with SPA fallback. Production builds then run the prerender phase: the client build's extra `static/js/prerender` entry (same build = matching minified css-module names + one core instance; shells never load it) renders `/` and every docs topic against per-route linkedom windows, injecting markup + dehydrated state into the shells through core's boot contract (`APP_ROOT_ID` / `STATE_SCRIPT_ID` / `injectPrerender`). The loom-specific parts are the config's hooks: `setup` points the providers at Contentful (`CTF_SPACE_ID`/`CTF_TOKEN` required), `routes` enumerates topics from the page listing and seeds the bench results, `validate` checks each topic's title and state key, `artifacts` writes the search index and the llms text files (`project/client/llms-text.mts`). Each probe render's dependencies (`renderPage`: `visit()` reads and `resource` keys) select the route's render mode (`static` / `reactive` / `server`, or `client` by rule; `render` config in `loom.config.ts`); only `static` routes are written as files. Every production build writes `server/manifest.json`, and `server/handler.js` (a bundled fetch handler) when a route or rule renders on request. Probes pass `prerenderRoute` a fourth argument, `{ holes: true }`, which the entry forwards to `renderPage`: the outermost instance that read `visit()` becomes a hole, selection uses only the reads outside holes, static and reactive shells carry an include marker plus anonymous fallback per hole (`render.stitch`: `client` / `ssi` / `esi`), and the handler serves each hole at `/_loom/fragment/<private|shared>/<id><path>`. Probes also pass `islands: true`: a route whose root instance isn't interactive hydrates as islands (`render.hydrate`), and when any route does, the build rebuilds the client with `static/js/islands.js` (lazy importers for the probed island components only) and renders again; island shells script that entry instead of the app entry, and every shell carries `window.__DOCUMENT_ROUTES__` for `createRoutes({ documentRoutes })`. With `render.hydrate.navigation: 'upgrade'` (the default) island shells also carry `window.__APP_ENTRY__`, and the first in-app navigation from an island page pushes the target and imports the app entry, whose `hydrate` swaps it in (`hydrateIslands({ upgrade })` from `@loom-js/core/islands`, `src/lib/island-upgrade.ts`); a failed import or a mount past `maxWait` loads the target as a document. Production builds bundle twice with the same options and entries (`src/prerender-build.ts`): the client build is unannotated, and only the second build's prerender closure, copied over the first's, names components and carries source keys (`<module>#<export>`); client code gets names only when devtools is wired, and never source keys. Every build precompiles component templates (`templates: 'precompile'`, the default): a source stage (`src/templates-stage.ts`, run with the devtools stage in one `onLoad`, `src/source-plugin.ts`) parses each module with acorn and rewrites each component's `html` template through core's `rewriteTemplates` (`@loom-js/core/precompile`), and `__LOOM_PRECOMPILED_TEMPLATES__` drops core's runtime template reader from every bundle; a template it can't trace to a component, or malformed component syntax, fails the build with file and line, and `templates: 'runtime'` keeps the reader. Core precompiles its own templates the same way in its rollup build (`packages/core/scripts/precompile-core-templates.ts`, rollup's parser). The docs app exports no `changeSources` and reads no visit input, so every route is `static (auto)` with no holes and no handler, and it leaves `render.hydrate.mode` at `auto`: its root (`PageLayout`) carries no signals and the probe finds islands on `/` and `/benchmarks`, but the hydration decision (`packages/build/src/hydration-decision.ts`) rejects them, because docs topics load more JS in an islands build (finer shared chunks), so every route hydrates as `app` and the output has no islands entry. The decision compares the app-only build with the islands build in gzip bytes (island routes lighter, app routes no heavier, first upgrade within `render.hydrate.upgradeBudgetKb`), covers only routes that have islands (a page with nothing interactive ships no JS either way, unless `stitch: 'client'` leaves it holes to fill, which makes it `app`), prints one `> hydrate:` line and is recorded as `hydrate` in `server/manifest.json`; `mode` and `hydrate.routes` pins skip it. `loom serve` runs a build as a reference CDN (files → handler → shell, reactive cache purged by `/_loom/changes/<source>`). The client boots via prime-then-`hydrate` (`bootstrap.ts`). `loom prerender` re-runs only the prerender phase against an existing `build/`. `loom dev` runs `setup` + `artifacts` (each run in a fresh worker) on start, after every rebuild and on `r` + Enter, so the search index and llms files are served in dev; a hook failure is a `[loom dev]` warning, not a crash. `loom dev --prerender` also renders every route, for testing hydration with live reload. Root `pnpm dev` supplies the CTF env via dotenvx; `pnpm -F @loom-js/loom dev` alone does not, and only warns.

`apps/sandbox` mirrors this layout (`apps/sandbox/loom.config.ts`), with its dev server on port 1001. It has no prerender section and needs no Contentful env.

`@loom-js/loom#build` depends on `@loom-js/bench#bench` (turbo.json), so the first `pnpm build` on a fresh cache runs the benchmark (about a minute, needs Chrome — puppeteer's locally, `@sparticuz/chromium` when `VERCEL=1`); later builds restore `results/latest.json` from cache unless the bench manifest/lockfile or core changed. The loom config copies the file to `static/bench/latest.json`, seeds it into the prerender bundle and adds `/benchmarks` in `routes`, and `validate` checks every framework name and the `bench:results` state key. The loom app imports only `@loom-js/bench`'s types (`src/types.ts`), so `type-check` never needs a results file.

`turbo.json` injects `API_URL` and `CTF_IS_PREVIEW` into both `build` and `dev` tasks. `*.stories.*` files are excluded from `build` task inputs so Storybook edits don't bust the app cache.

## Architecture

### `@loom-js/core` — the framework

The core is a **reactive, components-first** library with **no runtime dependencies**. Mental model and API surface are documented on the docs site (`https://loom-js-docs.vercel.app/docs`); the topic sources live in `docs/topics/` (pushed to Contentful with `docs/contentful-sync/`), and the content map (`docs/content-map.md`) points each topic at its source files. A future Claude Code instance editing this package should read the relevant topic first. `packages/core/README.md` is the short front door, not the reference. Key entry point: `packages/core/src/index.ts` re-exports from `activity`, `app`, `component`, `config`, `hydrate`, `lazy-import`, `router`, `settled`, plus the `types` module.

Concepts you will see across consumers:

- **`component(template)`** — Defines a component as a tagged-template render function. The root form is inferred from the template's top level: exactly one element is a single root, anything else (several nodes, text, a top-level interpolation) is fragment-rooted — there is no `<>` token. The function returns a `Component` (a callable that produces a `ContextFunction`). Lifecycle hooks `onCreated` / `onRendered` and a `node()` getter are passed via the props arg.
- **`activity(initialValue)`** — A pub/sub reactive primitive. `activity.effect(({ value }) => ContextFunction)` queues an effect that reruns when `update(newValue)` fires. Effects must return a `ContextFunction` (i.e. the result of calling a component).
- **`router(cb)` + `onRoute(event, opts)`** — SPA routing built on top of `activity` and the History API. `router` reacts to `Location` changes; `onRoute` is the click handler you bind to anchors/buttons.
- **`init({ app, root, onAppMounted })`** — Bootstraps the app by mounting the result of an `app: ContextFunction` into a DOM root.
- The `core/src/lib/` tree contains the internals: `templating/` (HTML parsing, the per-template plan and per-instance slots, custom-element registration, attribute updates), `context/`, `reactive.ts`, `mount.ts`. Edits in `templating/` affect every consumer.

`@loom-js/core` builds with rollup (ES + CJS bundles + a consolidated `index.d.ts` via `rollup-plugin-dts`). Output lands in `dist/`.

### Other packages

- **`@loom-js/pink`** — The design system: Pink Design 1.0 adopted from the archived appwrite/pink (`scss/` is the stylesheet source, `icons/` the SVG set + built icon font; `NOTICE` carries provenance and licenses) with loom components in `src/`. `build-package` compiles `scss/_index.scss` → `dist/pink.css`; consumers import `@loom-js/pink/pink.css` and `@loom-js/pink/icons.css`. Has Storybook at port 6006 and is the only package with a `build` script (alias for `build-storybook`). peerDep: `@loom-js/core`.
- **`@loom-js/build`** (`packages/build`) — the build tool: CLI + `defineConfig`, the default shell template, the esbuild assembly, the prerender pipeline (`src/prerender.ts`), render-mode selection (`src/render-modes.ts`), the manifest, the server handler (`src/handler-runtime.ts`, bundled per app by `src/server-handler.ts` from `dist/handler-runtime.mjs`), hole helpers (`src/holes.ts`: fragment URLs, classes, stitch syntax), islands (`src/islands.ts` selection and shells, `src/islands-entry.ts`, `src/islands-files.ts`, the `auto` decision in `src/hydration-decision.ts`; names and source keys in `src/devtools-plugin.ts`, the annotated second production build in `src/prerender-build.ts`) and `loom serve` (`src/serve.ts`). `node --test` suites drive the fixture apps under `tests/fixtures/app`, `tests/fixtures/render-app` (render modes, holes, handler, serve) and `tests/fixtures/islands-app` (islands): `pnpm -F @loom-js/build test-ci`. Consumer-visible changes here update the `build-tool` docs topic.
- **`@loom-js/esbuild-plugin-html-split`** (`packages/esbuild-plugin-html-split`) — the shell-per-route esbuild plugin `@loom-js/build` wraps; published for raw-esbuild users. Its README documents options, template args and chunk classification.
- **`@loom-js/adapter-vercel`** (`packages/adapter-vercel`) — `adapter: vercel()` in `loom.config.ts` writes `.vercel/output` after a production build (the contract is `packages/build/src/adapter.ts`, which names no host). `src/routes.ts` orders the routes as `loom serve` does, `src/runtime.ts` is the emitted function's wrapper (renames `Cache-Tag`, purges after an accepted change), `src/purge.ts` is the only import of `@vercel/functions`. The main entry gets bundled into every app's `server/handler.js` with the config, so it may import only Node builtins. `tests/output.test.mjs` compares the output with `loom serve` over build's `render-app` fixture; Vercel's own cache and purge only run in a real deployment. Consumer-visible changes update the `build-tool` docs topic.
- **`@loom-js/devtools`** (`packages/devtools`) — the inspector. `src/backend/` runs in the page against core's `@loom-js/core/devtools` entry; `src/frontend/` is a loom + pink HUD that `scripts/build.mjs` prebuilds into strings the backend inlines into a docked iframe (`srcdoc`) or a popup; `src/protocol/` is the versioned `postMessage` contract between them. `test-ci` builds the frontend, then runs wtr (protocol, backend loopback, real-HUD specs). The build tool's `devtools` config key (`packages/build/src/devtools-plugin.ts`) injects component names and registers the lazy loader. Consumer-visible changes update the `devtools` docs topic.

### Apps

- **`apps/loom`** (`@loom-js/loom`) — The documentation/marketing SPA. Pulls from Contentful (`@loom-js/contentful`). Lives at port 9092 in dev.
- **`apps/sandbox`** (`@loom-js/sandbox`) — Scratch SPA for trying core changes against a real build. A workspace member, so `type-check`, `build` and `dev` cover it and a core API change that breaks it fails in the same change. Lives at port 1001 in dev.
- **`apps/docs`** — Excluded from the workspace (see above). Treat as scratch space; running it requires invoking its scripts manually outside pnpm.

### Services

`services/api/*.ts` are Vercel serverless handlers. `services/vercel.json` rewrites `/api/(.*)` → `/api/$1`. They are exposed locally by `pnpm api` (port 2000) and consumed by apps via the `API_URL` env var (`__API_URL__` define is injected at build time by `clientConfig` in each app).

### Releases

- Use `pnpm changeset` to add a changeset for any package change.
- The GitHub Action (`publish-packages.yml`) opens a "Version Packages" PR on push to `main` and publishes when that PR merges. Do not bump versions manually.
- `lib/typescript-config` is the shared base tsconfig (`base.json`, `app.json`, `lib.json`); extend from it instead of duplicating compiler options.

## Tooling notes

- **Prettier config** (`.prettierrc`): 4-space tabs, single quotes, semicolons, no trailing commas, plus `prettier-plugin-sort-imports` (Sander Ronde's — **not** `@trivago/prettier-plugin-sort-imports`; the two share a short name but have different options) giving NPM-imports-then-local-imports ordering, a blank line between groups, alphabetical within each. Run `pnpm format` / `pnpm format:check`; the check also runs in CI (`format-check.yml`). Formatting matters for imports — let prettier handle them.
    - The plugin classifies "NPM package" by membership in the manifests listed in `.prettierrc`'s `packageJSONFiles` — **when adding a workspace, add its `package.json` to that list** or its deps will sort into the local group.
    - Four dev tools embed the legacy TypeScript compiler API that `typescript@7` removed (`prettier-plugin-sort-imports`, `rollup-plugin-dts`, `@rollup/plugin-typescript`, `ts-node`). Each gets its own nested `typescript@6` via the `readPackage` hook in `.pnpmfile.cjs` — overrides and `packageExtensions` cannot do this, because pnpm resolves their `typescript` peer from the workspace context (which is 7.x). Drop a tool's entry when it ships TS 7 support — see `openspec/changes/archive/2026-08-02-fix-prettier-import-sorting/`. Corollary: never pass the workspace's `typescript` into these tools (e.g. the `typescript:` option of `@rollup/plugin-typescript` in `rollup.config.ts`) — they must use their own. A fifth case, `@vercel/node` (compiles `services/api/*.ts` at deploy time), resolves TypeScript from the `services` workspace directly rather than via a peer dep; the old `typescript@6` pin there was dropped with `@vercel/node` 13 (TS 7 verified via `vercel dev` function compilation — the first real deploy after this lands is the final confirmation).
    - Tree-wide reformat commits are listed in `.git-blame-ignore-revs`; run `git config blame.ignoreRevsFile .git-blame-ignore-revs` once locally so `git blame` skips them.
- **TypeScript** is `strict` with `noUncheckedIndexedAccess` and `module: NodeNext` from the shared base. `target: ES2022`. Every workspace pins `typescript: ^7.0.2` (the Go-native compiler); only the four legacy-API dev tools above run on a nested TypeScript 6.
- **Hoist patterns live in `pnpm-workspace.yaml`** (`publicHoistPattern`; pnpm 12 no longer reads them from `.npmrc`): `@aws-sdk/*` and `@smithy/*` are public-hoisted for `@vercel/node`'s deploy-time type-check, which resolves with `preserveSymlinks` and cannot traverse pnpm's symlinked store — without the hoist, `S3Client`'s base class collapses and inherited methods (`send`) vanish as TS2339 in the services build logs. Reproduce with `tsc --preserveSymlinks` in `services/`.
- **Turbo cache**: outputs are `build/**` (apps) or `dist/**` (packages). `@loom-js/loom#build` is uncached: its output depends on Contentful content, which turbo can't see, so a cached build would serve stale pages after a publish. Don't add files into those directories by hand expecting them to persist — they get cleaned each build.
- **`.env.local`** at the repo root is loaded by dotenvx for `pnpm dev`. App-level env vars (`API_URL`, `CTF_IS_PREVIEW`) are listed in `turbo.json` so changing them invalidates the cache.

## Skills

- [terse-reports](.claude/skills/terse-reports/SKILL.md) — **Auto-load: invoke this skill before writing any plan, finding, status, or report-style response — every session, without being asked.**
- [solid-principles](.claude/skills/solid-principles/SKILL.md) — Enforce all five SOLID principles on new and refactored code in this repo.
- [tdd-workflow](.claude/skills/tdd-workflow/SKILL.md) — Enforce Red → Green → Refactor TDD using `@web/test-runner` + chai + sinon.
- [solid-audit](.claude/skills/solid-audit/SKILL.md) — Audit existing code for SOLID violations and maintain `SOLID-AUDIT-REPORT.md`.

## Skill Config Rule

If any change affects folder structure, import aliases, dependencies, test configuration, or architectural conventions, update `.claude/skills/skill-config.md` as part of that same task. This file is the source of truth for all skill behavior in this project.

## Audit Rule

Before modifying any existing file, check `SOLID-AUDIT-REPORT.md` for open violations in that file. If a 🔴 Critical violation exists, resolve it before adding new code. After fixing a violation, update the report entry to ✅ Resolved using the `solid-audit` skill.

## OpenSpec

The repo has an `openspec/` directory (with `changes/archive/` and `specs/`) and matching cursor commands/skills under `.cursor/`. The available `openspec-*` / `opsx:*` skills (propose, explore, apply, archive) are the intended workflow for anything spec-driven; reach for them when the user mentions OpenSpec, change proposals, or specs rather than improvising a parallel structure.
