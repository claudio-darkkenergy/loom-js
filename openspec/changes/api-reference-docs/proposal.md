# API reference at /docs/api

## Why

The docs explain concepts. Nothing lists what `@loom-js/core` exports, with each signature, parameter and type in one place. A reader who knows the name has to guess which topic covers it, and a signature in a topic is a hand-kept copy that can drift from the code.

## What Changes

- `/docs/api` lists every public export of `@loom-js/core`, and `/docs/api/<entry>` documents one import path: `core`, `core-server`, `core-islands` and `core-precompile`.
- The pages are generated at build time from the package's published type declarations and doc comments. Nothing is authored in Contentful, and a signature can't drift.
- Each export shows its signature, description, parameters, return value, examples, and a link to the topic that teaches it. Types get the same treatment, including unexported types that a public signature mentions.
- The build fails when a public export has no description. Today 10 of core's functions and components have none (two of those are internal), and neither do 55 of its types, so this change writes them.
- Exports that exist only for other loom packages are marked `@internal` and left out.
- The side nav gains an "API" group after the existing ones. Docs search and `llms.txt` cover the new pages.

## Capabilities

### New Capabilities

- `api-reference`: the routes, what each page shows, where the content comes from, and the build checks.

### Modified Capabilities

- `docs-information-architecture`: the side nav's order includes the API group.

## Impact

- `packages/core/src/**`: doc comments only, no code changes. They also improve editor tooltips.
- `apps/loom`: an extractor under `project/api/`, a page under `src/app/pages/api/`, a provider, the route table, `loom.config.ts` hooks, side nav and pagination links, search index, `llms.txt`, and the cache rule in `vercel.json`.
- A TypeScript 6 dev dependency in `apps/loom` under an alias, because TypeScript 7 has no JavaScript parser API.
- Docs: `docs/content-map.md` export coverage, and links from topics to the reference.
- Release: `@loom-js/core` patch.
- Not in this change: `@loom-js/build` (56 exported values, many only for its own tests, so it needs its exports trimmed first) and `@loom-js/pink` (it has its own topics, and none of its 46 exports has a comment).
