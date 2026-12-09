# Notes

## Spike: build constant folding (task 1.1)

A scratch dependency gated a marker function behind `__LOOM_PRECOMPILED_TEMPLATES__`, bundled with esbuild `--minify`, with and without `--define:__LOOM_PRECOMPILED_TEMPLATES__=true`:

| Guard shape                                                       | With define | Without |
| ----------------------------------------------------------------- | ----------- | ------- |
| Ternary choosing the call: `guard ? fail() : stage(input)`        | dropped     | kept    |
| Module const select: `const stage = guard ? null : bigStage`      | dropped     | kept    |
| Negated `if`: `if (!guard) return stage(input); throw …`          | dropped     | kept    |
| Early throw, then call: `if (guard) throw …; return stage(input)` | kept        | kept    |
| `globalThis.__LOOM_PRECOMPILED_TEMPLATES__` (the D4 fallback)     | kept        | kept    |

- Folding works when the guard sits in the expression that selects the stage. esbuild doesn't remove code after an `if (…) throw`.
- The `globalThis` fallback doesn't fold, so it's dropped from the design. Core uses the module const select (`typeof __LOOM_PRECOMPILED_TEMPLATES__ !== 'undefined' && __LOOM_PRECOMPILED_TEMPLATES__`).
- Task 2.3 re-checks this through core's rollup dist.

## Measurements (task 4.2)

Before is HEAD (`afa4839` packages, built in a worktree); after is this change. gzip -9, each file compressed on its own.

| What                                              | Before  | After   | Saved  |
| ------------------------------------------------- | ------- | ------- | ------ |
| Islands floor: islands entry + one trivial island | 17.5 KB | 14.3 KB | 3.2 KB |
| Docs app `/` boot JS (12 scripts in the shell)    | 44.6 KB | 42.4 KB | 2.3 KB |
| Docs app `/benchmarks` boot JS                    | 46.3 KB | 44.0 KB | 2.3 KB |
| Docs app `/docs/routing` boot JS                  | 46.8 KB | 44.6 KB | 2.2 KB |

- All 29 prerendered HTML files (26 routes plus shells) carry byte-identical app markup and dehydrated state before and after.
- The docs pages save less than the islands floor because templates add their precompiled data back, and the docs app has many of them.

## Found while applying

- **Core's own templates** (`Picture`, `Svg`, `RouteLink`) can't be found in core's minified dist, so core precompiles them in its rollup build (design D9).
- **`el(tag)`** builds its template from the tag at runtime, so no build sees it. Its shape is fixed, so `el-template.ts` builds the precompiled form directly; a parity spec checks it against the runtime reader for 18 tags, table parts and void tags included.

## Smoke test (task 4.3)

Production docs build under `loom serve`, headless Chrome:

- Passing:
    - the home page;
    - the CTA and header links navigate client-side (the window survives);
    - `/benchmarks` renders 24 result rows;
    - Ctrl+K opens search and shows results;
    - a direct load of `/docs/routing` shows 119 highlighted code blocks and hydrates, with no console errors.
- Failing, but the same at HEAD: content fetched after client navigation to a topic. The local API (`pnpm api`, port 2000) wasn't running, so the fetch is refused. The same script against the HEAD build fails the same two steps with the same errors.
