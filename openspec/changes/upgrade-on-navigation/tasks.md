# Tasks

## 1. Spike

- [ ] 1.1 In an islands build of the docs app (auto mode), confirm that the islands entry and the app entry share one core chunk. Then, from the browser console on `/`, push `/docs/routing` and `import()` the app entry: the app swaps in `/docs/routing` with no document load and no errors. Record the result in `notes.md`. If either part fails, stop and revisit D3/D4 before continuing.

## 2. Core: upgrade

- [ ] 2.1 `_lifeCycles.observe` is idempotent per root (D7). Spec: observing a root twice dispatches each mount and unmount once.
- [ ] 2.2 Internal app-mounted signal: `hydrate` resolves a per-window deferred after its swap, and on the empty-root path (D4). Spec: the deferred resolves after the swap mutation, never before.
- [ ] 2.3 `hydrateIslands({ upgrade })`, covering D1, D2 and D5:
    - exits document mode;
    - captures scroll and pushes the target;
    - imports the entry and awaits the app-mounted signal within `maxWait`;
    - scrolls to the fragment or the top;
    - falls back with `location.replace` on a rejected import or an expired bound;
    - treats any navigation while pending as a document load.

    Specs use a test app entry served from the fixture, covering: upgrade, fallback on a rejected import, fallback on timeout, fragment scroll, back restoring the island offset, and a second click while pending.

- [ ] 2.4 `route()` in document mode calls the upgrade when configured, and otherwise behaves as today (D2). Spec: an island's `route(null, { href })` upgrades, and without `upgrade` it still assigns `location`.
- [ ] 2.5 Delegated link listener and intent preload (D6). Specs cover:
    - a plain anchor upgrades;
    - document routes, other origins, `target`, `download`, modifier keys and default-prevented clicks all fall through;
    - the first hover, focus or touch adds exactly one `modulepreload`;
    - nothing is fetched at boot.
- [ ] 2.6 The initial route after an upgrade loads its route stylesheets before rendering. Spec with `createRoutes({ assets })`; fix the router if the spec fails.
- [ ] 2.7 Update `island-hydration` docs comments and `hydrateIslands`' doc block. Run `type-check`, `type-check-tests` and `test-ci` for core.

## 3. Build: wiring and report

- [ ] 3.1 `render.hydrate.navigation: 'upgrade' | 'document'` in `config.ts` and `resolve-config.ts`, defaulting to `'upgrade'`. An unknown value fails naming it. Test in the build suite.
- [ ] 3.2 Island shells get `window.__APP_ENTRY__` (the app shell's entry URL) when `navigation` is `'upgrade'`. The islands entry passes `upgrade` from it and `__DOCUMENT_ROUTES__` (D3). Tests on `tests/fixtures/islands-app` cover:
    - the shell carries the URL, with no script tag or preload for it;
    - with `'document'`, no URL is set and `upgrade` isn't passed.
- [ ] 3.3 Report and manifest app figure (D8): app entry closure plus the route's page chunk closure, from the html-split route-to-importer mapping. Routes whose importer can't be resolved say so. Test: an `app` route's figure exceeds the entry's when its page is a lazy chunk.
- [ ] 3.4 End-to-end on the islands fixture with puppeteer:
    - clicking a link on an island page upgrades without a document load, verified with a window marker;
    - back renders the island route client-side.

    Run `test-ci` for build.

## 4. Docs app

- [ ] 4.1 Find the cause of the 1.4 KB and 3 scripts that docs routes gain in an islands build. Fix it if the build causes it, or record why in `notes.md`.
- [ ] 4.2 Measure per D9 and record in `notes.md`:
    - `app` vs `auto` with upgrade on `/`, `/benchmarks` and two topics;
    - an upgrade navigation from `/` to a topic against a document load of it.
- [ ] 4.3 Apply the decision in `apps/loom/loom.config.ts` with a corrected comment. Browser check on the production build:
    - CTA and header links from `/` upgrade;
    - Cmd/Ctrl+K works before and after an upgrade;
    - topic titles follow navigation;
    - back to `/` works;
    - directly loaded docs pages show the side nav.

## 5. Docs and release

- [ ] 5.1 `docs/topics/11-hydration.md`:
    - Limitations: navigation upgrades, document routes still load documents, `navigation: 'document'`;
    - "When islands pay off": corrected numbers, counting every script the page loads;
    - the docs app walkthrough reflects the decision.

    Also update `docs/topics/15-build-tool.md` for `render.hydrate.navigation` and the report figure, and update `docs/content-map.md`.

- [ ] 5.2 Changesets: core minor (`hydrateIslands` `upgrade`) and build minor (`navigation`, app entry global, report figure). Run `node packages/create/scripts/check-release-sync.mjs` and add a create changeset if it asks.
- [ ] 5.3 Update `SOLID-AUDIT-REPORT.md` entries for new and touched core and build modules, with spec mapping. Update `.claude/skills/skill-config.md` and CLAUDE.md where the islands paragraph describes navigation.
- [ ] 5.4 Full verification:
    - `pnpm build`;
    - `test-ci` for core, build, create, loom and devtools;
    - `format:check`;
    - `openspec validate --strict`.
- [ ] 5.5 After the code is on main, push and publish the `hydration` and `build-tool` topics.
