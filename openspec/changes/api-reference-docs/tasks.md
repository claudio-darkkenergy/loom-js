# Tasks

## Working alongside other changes

Other sessions are applying `log-service-cleanup`, `vercel-adapter`, `create-layout-conversion` at the same time.

- **Own worktree:** work in a git worktree on a branch from `edge`, never in the main checkout. Sessions sharing one checkout overwrite each other.
- **Ship one at a time:** before shipping, merge the latest `edge` and resolve conflicts in shared files (`CLAUDE.md`, `SOLID-AUDIT-REPORT.md`, `docs/content-map.md`, `.claude/skills/skill-config.md`, `docs/topics/15-build-tool.md`, `pnpm-lock.yaml`, `.github/workflows/core-tests.yml`). Never push `main` while a Release run is in flight. Suggested order: `log-service-cleanup`, `vercel-adapter`, `api-reference-docs`, `create-layout-conversion`.

## 1. Extractor

- [ ] 1.1 Tests first, on small declaration fixtures: export list, functions, overloads, constants, interfaces and type aliases, every supported tag, `@internal`, supporting types, and links between names.
- [ ] 1.2 Tests first for the checks: every missing description and parameter is named in one error, and an unknown topic link fails.
- [ ] 1.3 Add `typescript-6` (`npm:typescript@^6`) to `apps/loom` behind one helper, and implement `project/api/`. Note the alias and when it can go in `CLAUDE.md`'s tooling notes.

## 2. Core's doc comments

- [ ] 2.1 Tag internal exports `@internal` (the content map's exclusions and the marker helpers only the build tool imports). Give the maintainer the list to confirm before writing the rest.
- [ ] 2.2 Write the missing descriptions, `@param`, `@returns` and topic links for `./server`, `./islands` and `./precompile`.
- [ ] 2.3 The same for `.`, functions first, then types. Check each against its topic and fix whichever is wrong.
- [ ] 2.4 Turn on the check against the real declarations. Confirm core's JS bundles are byte-identical to before.

## 3. Pages

- [ ] 3.1 Tests first: nav and pagination links are absolute, the API route matches before `/docs/:topic`, and the listing-only load fills the nav.
- [ ] 3.2 Make the docs links absolute and add the listing-only load.
- [ ] 3.3 Build the API page, its provider and its JSON artifact, following `/benchmarks`. Include the index, the entry page, and the not-found message.
- [ ] 3.4 Add the "API" nav group, and include it in previous/next order.
- [ ] 3.5 `loom.config.ts`: routes, shell, `meta`, `validate`, the reserved-slug check, and the artifact in `loom dev`.
- [ ] 3.6 Extend the immutable cache rule in `vercel.json` to the new chunk, and to `DocsSearch-*`, which it misses today.

## 4. Search and llms.txt

- [ ] 4.1 Tests first, then: an index entry per export, and the API section in `llms.txt`. `llms-full.txt` links to the reference and doesn't repeat it.

## 5. Docs and release

- [ ] 5.1 `docs/content-map.md`: say that the reference covers every export, and point the exclusion list at `@internal`.
- [ ] 5.2 Link each topic's API section to its reference entries. Push and publish those topics only after the pages are live.
- [ ] 5.3 Update `CLAUDE.md` and the audit report. Changeset: `@loom-js/core` patch.

## 6. Verify

- [ ] 6.1 `test-ci` for loom and core, type-checks, `pnpm build`, `format:check` and `openspec validate --strict`.
- [ ] 6.2 Compare a topic page's scripts and state with a build from before the change.
- [ ] 6.3 In a browser: deep link, in-app navigation both ways, side nav and previous/next from a nested page, search to an entry, unknown path, and phone width.
