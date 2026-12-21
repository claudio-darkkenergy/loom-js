# Tasks

## Working alongside other changes

Other sessions are applying `log-service-cleanup`, `api-reference-docs`, `create-layout-conversion` at the same time.

- **Own worktree:** work in a git worktree on a branch from `edge`, never in the main checkout. Sessions sharing one checkout overwrite each other.
- **Ship one at a time:** before shipping, merge the latest `edge` and resolve conflicts in shared files (`CLAUDE.md`, `SOLID-AUDIT-REPORT.md`, `docs/content-map.md`, `.claude/skills/skill-config.md`, `docs/topics/15-build-tool.md`, `pnpm-lock.yaml`, `.github/workflows/core-tests.yml`). Never push `main` while a Release run is in flight. Suggested order: `log-service-cleanup`, `vercel-adapter`, `api-reference-docs`, `create-layout-conversion`.

## 1. Settle the unknowns on a real preview

- [ ] 1.1 Ask the maintainer before creating a Vercel project or deploying anything. Use a throwaway project, not the docs site's.
- [ ] 1.2 Hand-write a minimal `.vercel/output` and deploy it with `vercel deploy --prebuilt`. Check: the Node launcher accepts `export default { fetch }`; `request.url` keeps the original path and query after a rewrite; `docs/a/index.html` answers `/docs/a`; `Vercel-Cache-Tag` with `invalidateByTag` refreshes a cached page; how a `vercel.json` with redirects combines with `.vercel/output`.
- [ ] 1.3 Record the answers in `design.md` and correct D3 and D4 if any differ.

## 2. The adapter contract in `@loom-js/build`

- [ ] 2.1 Tests first: an adapter runs once after the final output (including an islands rebuild), in `loom prerender`, and for an app without `prerender`; never in development builds, `dev` or `serve`; a throw fails the command by name.
- [ ] 2.2 Tests first: the context's files exclude `server/` and the prerender entry and mark hashed names immutable; an unsupported `render.stitch` fails before `outDir` is wiped.
- [ ] 2.3 Implement `src/adapter.ts`, the `adapter` field in `config.ts` and `resolve-config.ts`, the calls in `build.ts` and `cli.ts`, and the exported types.

## 3. `@loom-js/adapter-vercel`

- [ ] 3.1 Scaffold `packages/adapter-vercel` like `packages/esbuild-plugin-html-split`. Add it to `.prettierrc`'s `packageJSONFiles`.
- [ ] 3.2 Tests first for the routes: specificity order, client routes inside wider patterns, escaped path characters, and no function for a static build.
- [ ] 3.3 Tests first for the wrapper, with an injected purge: header rename, one purge call per change, no purge on 401, 404 and 500, and 502 when it throws.
- [ ] 3.4 Implement the output writer, the routes and the wrapper. Keep `@vercel/functions` behind one helper module.
- [ ] 3.5 Parity test: run one request list against `loom serve` and against a small local router over `.vercel/output`, on the `render-app` fixture, and compare status, body and cache headers.
- [ ] 3.6 Test that `server/handler.js` contains no `esbuild` or `@vercel/functions` code.

## 4. Prove it on Vercel

- [ ] 4.1 With the maintainer's go-ahead, deploy the `render-app` fixture to the throwaway project and run the parity request list against it.
- [ ] 4.2 On the same preview: a reactive page goes `MISS` then `HIT`, a change request refreshes only its dependents, and two cookies get two private fragments.
- [ ] 4.3 Record the results in `design.md`. Ask before deleting the project.

## 5. Docs and release

- [ ] 5.1 `docs/topics/15-build-tool.md`: a "Deploy to Vercel" section with the config line, project settings, change secrets and a webhook set up by hand, the first-view-is-old behavior, and the CMS cache-lag warning. Replace "a host adapter wraps the endpoint" with a link to it. Update `docs/content-map.md`.
- [ ] 5.2 Update `CLAUDE.md`, `.claude/skills/skill-config.md` and the audit report's module list.
- [ ] 5.3 Changesets: `@loom-js/build` minor, `@loom-js/adapter-vercel` minor, `@loom-js/create` patch. Run `check-release-sync`.
- [ ] 5.4 Run `test-ci` for build, adapter-vercel and create, all type-checks, `pnpm build`, `format:check` and `openspec validate --strict`. The docs app's output must not change.
- [ ] 5.5 At ship time: the maintainer's first hand-publish of the new package and its trusted publisher, then push and publish the `build-tool` topic.
