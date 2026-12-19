# Design

## Context

`selectHydration` gives a route with a static root `mode: 'islands'`, with or without islands. With none, `toIslandShell` strips the app's scripts and adds nothing. Three places then treat that route like one that needs the islands entry:

```
selectHydration ─► islands, no islands
                      ├─ renderRoutes: decision is `app`      ─► app   (a rejection)
                      ├─ renderRoutes: no islands entry found ─► app   (a `loom prerender` re-run)
                      └─ holes + stitch 'client'              ─► no JS (nothing fetches the holes)
```

Holes are filled in the browser by `stitchHoles`, which only `hydrate` and `hydrateIslands` call.

## Goals / Non-Goals

**Goals:**

- A route that needs no script ships none, whatever the decision and however the build is re-rendered.
- A route whose holes need the client gets a script.

**Non-Goals:**

- Deciding per route which islands to keep. The decision stays per build.
- A standalone script that only stitches holes (see D3).
- Request-time changes: the handler reads each route's mode from the manifest.

## Decisions

### D1: Script-free is `islands` with an empty list, not a new mode

The manifest, the handler, `toIslandShell` and document routes already handle `mode: 'islands'` with no islands correctly. A third mode (`'none'`) would add a value to the config and the manifest, and to every reader of them, for the same output. The route line keeps the reason `nothing interactive` and says `no JS`.

After a rejection the report can therefore show `> hydrate: app (…)` for the build and `hydrate: islands (nothing interactive), no JS` for `/legal`. The decision line is about routes with islands; the docs say so.

### D2: One condition for needing the islands entry

A route needs the islands entry only if it has islands. `renderRoutes` applies the decision, and the "no islands entry" fallback, only to those routes. `decideHydration` takes its `auto` island routes from those with islands, so script-free routes never count toward the checks. Their figures (0 KB against the app page) always passed anyway. The change that matters is a build with pinned islands and `auto` script-free routes: today it can run a decision, reject nothing and bundle a third time.

### D3: Client-stitched holes need a script, so the route hydrates as `app`

With `stitch: 'client'`, no islands and at least one hole, `auto` picks `app`, with the reason `N hole(s) stitched in the browser`. `hydrate` stitches the holes before it renders.

The alternative is a small stitch-only entry, or the islands entry with an empty registry. Either is lighter than the app, but it is another entry to build and measure, and the islands entry may have just been rejected. It can follow if such pages turn out to be common.

A route pinned to `islands` fails the build, as a pinned route with an interactive root does. The message gives the three ways out: pin it to `app`, set `stitch` to `'ssi'` or `'esi'`, or give the page an island.

`server` routes render whole and have no holes, so they aren't affected.

### D4: Script-free pages stay document routes

Every shell lists them in its document routes, as it does today when islands are kept. A link from an app page to `/legal` is then a document load, also after a rejection, where it was an in-app navigation in 0.11.0. The alternative, leaving them out so the app renders them, would make the same page behave differently depending on the decision.

### D5: The app entry URL only where a page can upgrade

`__APP_ENTRY__` is written when any route hydrates as islands. Only the islands entry reads it, so it's now written when any route has islands. A rejected build's shells carry none.

## Risks / Trade-offs

- **App entry side effects don't run on script-free pages.** Analytics or error reporting started in `bootstrap.ts` already doesn't run there when islands are kept; now it also doesn't after a rejection. → Docs say so, with the `hydrate.routes` pin to `app`.
- **Hole pages get heavier.** They go from no script to the app. → They were broken without it; `ssi` and `esi` keep them script-free.
- **A build that pinned a hole-only page to `islands` now fails.** → It shipped unfilled holes; the message names the fix.
- **Inference misses.** A page is script-free only if the probe saw nothing interactive, so behavior attached outside components (a listener added in `bootstrap.ts`) is lost. Same rule and same pin as above.
