# Tasks

## Working alongside other changes

Other sessions are applying `vercel-adapter`, `api-reference-docs`, `create-layout-conversion` at the same time.

- **Own worktree:** work in a git worktree on a branch from `edge`, never in the main checkout. Sessions sharing one checkout overwrite each other.
- **Ship one at a time:** before shipping, merge the latest `edge` and resolve conflicts in shared files (`CLAUDE.md`, `SOLID-AUDIT-REPORT.md`, `docs/content-map.md`, `.claude/skills/skill-config.md`, `docs/topics/15-build-tool.md`, `pnpm-lock.yaml`, `.github/workflows/core-tests.yml`). Never push `main` while a Release run is in flight. Suggested order: `log-service-cleanup`, `vercel-adapter`, `api-reference-docs`, `create-layout-conversion`.

## 1. Test setup

- [x] 1.1 Add `test-ci` (`node --test "tests/*.test.mjs"`) and the `esbuild` dev dependency to `services`, with a helper that bundles a module for a test.
- [x] 1.2 Write the failing tests for every scenario in the spec: handler tests with a fake store and clock, S3 store tests with a fake client, including the conditional write options, a 412 and a 409 followed by success, a racing first write, and giving up after five attempts.

## 2. Implementation

- [x] 2.1 `utils/log-entry.ts`, `utils/log-store.ts`, `utils/s3-log-store.ts` and `utils/log-handler.ts`.
- [x] 2.2 Reduce `api/log.ts` to reading the environment and wiring.

## 3. Wiring and records

- [x] 3.1 Add the suite to `.github/workflows/core-tests.yml`.
- [x] 3.2 Mark both `services/api/log.ts` entries ✅ Resolved in `SOLID-AUDIT-REPORT.md`, with the new modules and their tests. Update `.claude/skills/skill-config.md` and `CLAUDE.md`.

## 4. Verify

- [x] 4.1 `test-ci`, `type-check`, `tsc --preserveSymlinks` in `services/`, `format:check` and `openspec validate --strict`.
- [x] 4.2 Run the handler under `pnpm api` with a stubbed store, and send a real browser `track()` from the sandbox: preflight 204, POST 200.
- [x] 4.3 After deploy, check the production preflight returns 204. Ask the maintainer before posting a real event, since it writes to the production bucket.
