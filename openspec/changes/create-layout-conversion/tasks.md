# Tasks

## Working alongside other changes

Other sessions are applying `log-service-cleanup`, `vercel-adapter`, `api-reference-docs` at the same time.

- **Own worktree:** work in a git worktree on a branch from `edge`, never in the main checkout. Sessions sharing one checkout overwrite each other.
- **Ship one at a time:** before shipping, merge the latest `edge` and resolve conflicts in shared files (`CLAUDE.md`, `SOLID-AUDIT-REPORT.md`, `docs/content-map.md`, `.claude/skills/skill-config.md`, `docs/topics/15-build-tool.md`, `pnpm-lock.yaml`, `.github/workflows/core-tests.yml`). Never push `main` while a Release run is in flight. Suggested order: `log-service-cleanup`, `vercel-adapter`, `api-reference-docs`, `create-layout-conversion`.

## 1. Command

- [ ] 1.1 Tests first: `--convert` values, the default directory, allowed and rejected flags, and the help text.
- [ ] 1.2 Implement in `args.ts` and `usage.ts`, and branch in `cli.ts` before the scaffold flow.

## 2. Planning

- [ ] 2.1 Tests first for detection: layout, language, formatter, package manager, task runner, and "not a loom app".
- [ ] 2.2 Tests first for to-monorepo: the round-trip comparison with scaffolding over every combination, formatter and package manager.
- [ ] 2.3 Tests first for edited apps: added dependencies and scripts, changed compiler options, extra ignore lines, `.env.local`, a `vercel.json`, and leftover build output.
- [ ] 2.4 Tests first for to-single: the round trip back, and every refusal, alone and together.
- [ ] 2.5 Implement `src/convert/` (detect, plan in each direction, file edits) as pure functions over a file map, reusing the renderers.

## 3. Applying

- [ ] 3.1 Tests first: git checks, the printed plan, confirm, decline, piped run, install on and off, and that a refused run leaves the tree byte-identical.
- [ ] 3.2 Implement applying, the closing message, and the undo commands.

## 4. Docs and release

- [ ] 4.1 Create's README, `docs/topics/01-getting-started.md`, `docs/content-map.md` and `CLAUDE.md`.
- [ ] 4.2 Changeset: `@loom-js/create` minor.

## 5. Verify

- [ ] 5.1 `pnpm turbo run test-ci --filter=@loom-js/create`, type-check, `format:check` and `openspec validate --strict`.
- [ ] 5.2 With real installs under npm, pnpm, yarn and bun: scaffold, convert to monorepo, run `build`, `type-check` and `format:check` from the root, convert back and run them again.
- [ ] 5.3 Follow the printed undo commands once, in an app with an ignored `.env.local`, and confirm the tree is back to its commit and the file is back in place.
- [ ] 5.4 After the release is on npm, push and publish the `getting-started` topic.
