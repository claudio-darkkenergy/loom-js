# Convert an app between single and monorepo layouts

## Why

`@loom-js/create` asks for a layout up front, when most people can't know whether they'll need a monorepo. Changing later means moving every file by hand and rewriting the workspace, TypeScript, formatter and task-runner setup. The two layouts were kept parallel so a tool could do this.

## What Changes

- `npx @loom-js/create --convert monorepo` turns a single app into a monorepo with the app at `apps/web`. `--convert single` does the reverse. Both work in the current directory, or in one given as the argument.
- It moves the app's files and edits the few that must change. It doesn't regenerate anything, so the user's own code and settings survive.
- The plan is printed first. It changes files only after a yes, or with `--yes`.
- It refuses when git couldn't undo the result: outside a git repository, or with uncommitted changes. It commits nothing, so the user reviews the diff.
- Going back to single works only while the monorepo still holds one app and nothing else. Otherwise it stops and lists every reason.

## Capabilities

### New Capabilities

- `app-layout-conversion`: the command, what moves and what is edited, the safety rules, and when it refuses.

### Modified Capabilities

- `app-scaffolding`: refusing a non-empty directory applies to scaffolding, not to `--convert`.

## Impact

- `packages/create/src/`: `args.ts`, `cli.ts`, `usage.ts`, and a new `convert/` folder. Existing renderers supply the new root files.
- Tests: converting every scaffold combination and comparing it with the same choices scaffolded in the other layout.
- Docs: create's README, the `getting-started` topic, `docs/content-map.md`.
- Release: `@loom-js/create` minor.
