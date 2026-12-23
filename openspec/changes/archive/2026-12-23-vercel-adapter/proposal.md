# Deploy a loom build to Vercel

## Why

`loom build` can produce server and reactive routes, holes and a content-change endpoint, but only `loom serve` runs them. To deploy one, an app has to write its own function, routing rules, cache-tag translation and purge call, and the docs say "a host adapter wraps the endpoint" without one existing. Nothing beyond static files has run on a real host yet.

## What Changes

- `defineConfig` accepts `adapter`. An adapter runs once after a production `loom build` or `loom prerender` and turns the build into the host's own output. `@loom-js/build` defines the contract and knows no host by name.
- New package `@loom-js/adapter-vercel`. `adapter: vercel()` writes `.vercel/output` (Vercel's Build Output API, version 3): public files, one function for everything rendered on request, and routing in the order `loom serve` uses (files, then handler, then root shell).
- On Vercel, reactive pages and shared fragments are cached at the CDN under their `loom-…` tags, and an authorized `POST /_loom/changes/<source>` purges the changed tags itself.
- A build that Vercel can't serve correctly fails with the reason: `render.stitch` set to `ssi` or `esi`, because Vercel's CDN processes neither.
- An app with no server or reactive routes and no holes deploys as files only, with no function.

## Capabilities

### New Capabilities

- `host-adapters`: the `adapter` config field, when adapters run, what they receive, and how they reject a build.
- `vercel-deployment`: what `@loom-js/adapter-vercel` writes, how requests route, how responses are cached, and how content changes purge.

### Modified Capabilities

None. The handler, manifest and changes response stay as specified, and `loom serve` ignores the adapter.

## Impact

- `packages/build/src/`: `config.ts`, `resolve-config.ts`, `build.ts`, `cli.ts`, `index.ts`, and a new `adapter.ts`.
- New workspace `packages/adapter-vercel`, with `@vercel/functions` bundled into the emitted function. Register it in `.prettierrc`'s `packageJSONFiles`, `CLAUDE.md` and `.claude/skills/skill-config.md`.
- Docs: `build-tool` topic, `docs/content-map.md`.
- Release: `@loom-js/build` minor, `@loom-js/adapter-vercel` first publish (by hand, then trusted publishing), `@loom-js/create` patch because its `^0.11` range no longer covers `build`.
- Not in this change, in likely order: moving the docs site onto the adapter with reactive topics, `loom setup changes` (creating secrets and CMS webhooks), and `--adapter` in `@loom-js/create`.
