# Proposal

## Why

Since component-islands, every build injects component names and source keys into every module that declares a component. Only the prerender bundle (and the handler, which bundles it) reads source keys, and names matter in the browser only to devtools. Even so, the shipped client carries both: +1.9 KB gzip on the docs app, which has no islands at all. This also breaks the `build-tool-config` requirement that a default production build injects no names.

## What Changes

- Annotations (component names and source keys) are injected only into the prerender bundle. The client entry, its chunks and the islands entry carry no annotation calls.
- Production builds run a second esbuild build with the client build's exact options and entries, with every module annotated, and keep only its prerender closure, written over the client build's copy. The client build itself is no longer annotated. Identical entries mean an identical css graph, so css-module class names match the client's.
- With devtools wired (`'dev'` in development, or `'lazy'`), client modules get component names and activity labels again, but source keys never, since nothing in the browser reads them.
- The handler inherits this through the prerender bundle; no handler change. Development stays a single build, annotated only when devtools is wired.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `build-tool-config`: "Name injection follows devtools availability" applies to client output. The production prerender bundle is always annotated.
- `island-delivery`: "Components carry source keys" goes into the production prerender bundle, and client output carries none beyond the islands entry's registry keys.

## Impact

- `packages/build/src/devtools-plugin.ts`: a `sourceKeys` mode for the prerender build. Client modules are annotated only when devtools is wired, and then without source keys.
- New `packages/build/src/prerender-build.ts` (the second build and the closure copy); `build.ts` runs it after every production client build, the islands rebuild included.
- `packages/build/tests/build.test.mjs` and `islands.test.mjs`: the "default production build" test flips to "no names, no source keys in client JS". New assertions cover prerender-bundle annotation and css-module parity.
- One extra esbuild build per production client build (about 90 ms on the docs app).
- `docs/topics/15-build-tool.md` annotation paragraph, CLAUDE.md, and a build patch changeset.
