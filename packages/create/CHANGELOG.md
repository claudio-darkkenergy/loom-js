# @loom-js/create

## 0.1.11

### Patch Changes

- 436fa6e: Scaffolds the new `@loom-js/core` and `@loom-js/build` minor ranges.

## 0.1.10

### Patch Changes

- 795d485: New apps use `@loom-js/build` 0.12.

## 0.1.9

### Patch Changes

- ae898db: Scaffolds target `@loom-js/build` 0.11, whose `auto` hydration keeps islands only when they pay off.

## 0.1.8

### Patch Changes

- 1543a3c: Scaffolds target `@loom-js/core` 0.28 and `@loom-js/build` 0.10, so app-hydrated pages in new apps' islands builds don't load the island runtime.

## 0.1.7

### Patch Changes

- 2603777: Scaffolds target `@loom-js/core` 0.27 and `@loom-js/build` 0.10, so island pages in new apps upgrade to the app on navigation.

## 0.1.6

### Patch Changes

- fea72bf: Scaffolds target `@loom-js/core` 0.26 and `@loom-js/build` 0.9, so new apps ship with precompiled templates and without core's runtime template reader.

## 0.1.5

### Patch Changes

- 1ba740b: Scaffolds target `@loom-js/core` 0.25 and `@loom-js/build` 0.8. The app template passes the build's `window.__DOCUMENT_ROUTES__` to `createRoutes({ documentRoutes })`, so routes the build hydrates as islands load as documents.

## 0.1.4

### Patch Changes

- 8458f45: The server template's `prerenderRoute` forwards the build's options to `renderPage`, so per-visit subtrees can be split out as holes.

## 0.1.3

### Patch Changes

- f5408bb: The server template's `prerenderRoute` takes the build's `request` and renders through core's `renderPage`, so `loom build` can choose each route's render mode.

## 0.1.2

### Patch Changes

- 0033a4b: The formatter leaves `pnpm-workspace.yaml` alone. pnpm rewrites that file in its own style (after `pnpm approve-builds`, or when it adds a release-age exclusion during install), which made `format:check` fail on a fresh pnpm app.

## 0.1.1

### Patch Changes

- 0d73a7a: Published from CI through npm trusted publishing, with a provenance attestation. No code changes.

## 0.1.0

### Minor Changes

- 2f0b25d: New package: `npm create @loom-js` (or `npx @loom-js/create`, `pnpm create @loom-js`, `yarn create @loom-js`, `bun create @loom-js`) scaffolds a standalone loom app that builds with `@loom-js/build`. Defaults: a single app, server-first (every route prerendered, then hydrated), TypeScript, Biome formatting, a new git repository with one commit, and dependencies installed. Options: `--layout monorepo` (the app at `apps/web`, with `--task-runner turbo`), `--spa`, `--ui pink`, `--tailwind`, `--formatter biome|prettier|none`, `--js`, `--git new|none|<url>` and `--no-install`. Unanswered choices are prompted for in a terminal.
