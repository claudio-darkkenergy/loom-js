---
slug: build-tool
title: Build Tool
---
loom ships its own build tool. `@loom-js/build` turns a `loom.config.ts` into a production bundle, one HTML shell per route, and — when asked — prerendered pages with their state embedded; esbuild does the bundling underneath. This topic covers the commands, the config, and the prerender hooks.

## The blessed build

One `loom build` produces everything a loom app needs to be served statically: the entry bundle and its code-split chunks under `static/js/`, each standalone stylesheet under `static/styles/`, an `index.html` shell per route, your static files copied across, and — with a `prerender` section — a rendered `index.html` per page carrying its [dehydrated state](/docs/dehydrated-state). The pieces the tool assembles are all things you could wire by hand (the [Server Rendering](/docs/server-rendering) topic shows the prerender loop in forty lines); the tool exists so no app has to.

**Inclusion** `npm i -D @loom-js/build` — `@loom-js/core` is a peer dependency, because the shells carry its boot contract.

`@loom-js/build` is pre-1.0: the option surface may move between minor versions.

## Quick start

`npm create @loom-js` writes all of this for you (see [Getting Started](/docs/getting-started)). By hand:

```ts
// loom.config.ts
import { defineConfig } from '@loom-js/build';

export default defineConfig({
    entry: './src/bootstrap.ts',
    routes: ['/', '/docs'],
    styles: ['./public/styles/base.css']
});
```

```json
{
    "scripts": {
        "build": "loom build",
        "dev": "loom dev"
    }
}
```

`loom build` emits to `build/`:

```
build/
  index.html             shell for /
  docs/index.html        shell for /docs
  static/js/spa.js       the entry bundle (+ shared chunks beside it)
  static/styles/base.css
```

`loom dev` watches, rebuilds and serves `build/` with `index.html` as the fallback for every unknown path, so client-side routes deep-link in dev. With a [`prerender`](#prerendering) section it also writes the files your `artifacts` hook generates, so a search index or an `llms.txt` is served in dev at the same path as in production.

The shell owns the app root — the entry boots onto it rather than creating one:

```ts
// src/bootstrap.ts
import { APP_ROOT_ID, hydrate } from '@loom-js/core';

import { App } from './app';

hydrate({ app: App(), root: document.getElementById(APP_ROOT_ID) ?? undefined });
```

`hydrate` and `init` both work here — see [Bootstrapping](/docs/bootstrapping) and [Client Hydration](/docs/hydration). A prerendered page needs `hydrate`; an empty shell mounts either way.

## Commands

| Command | What it does |
| --- | --- |
| `loom build` | Wipes `outDir`, bundles, emits the shells and copies. In production mode, runs the prerender phase when one is configured. |
| `loom dev` | Development mode: watch and serve with SPA fallback. Runs `setup` and `artifacts` on start and after every rebuild; renders routes only with `--prerender`. |
| `loom prerender` | Re-runs only the prerender phase against the current `outDir` — iterate on hooks without a full rebuild. |
| `loom serve` | Serves an existing build the way a CDN would: files first, then the server handler, then the root shell. Caches reactive pages and purges them on content changes (see [Content changes](#content-changes)). |

Flags: `--mode development|production`, `--outDir <dir>` (also the `LOOM_BUILD_DIR` environment variable), `--config <file>`, and for `loom dev` only, `--prerender` (see [In dev](#in-dev)).

**Mode** is the one switch the tool keys everything off. `build` and `prerender` are production unless `--mode development` is passed or `NODE_ENV=development` is set; `dev` is always development. An app never sets minification or sourcemaps by hand:

| Production | Development |
| --- | --- |
| minified, no sourcemaps | readable, sourcemaps |
| route-scoped shells — each links only its own chunks | one superset shell — dev serves a single fallback |
| two-pass CSS (one mangle pool for JS and CSS) | single pass |
| `__DEV__` is `false` | `__DEV__` is `true` |

## Config

`defineConfig` takes a config object, or a function of `{ mode }` for anything that differs between development and production. Every field is bundler-neutral; `esbuild` is the only one that names the engine.

```ts
import { defineConfig } from '@loom-js/build';

export default defineConfig(({ mode }) => ({
    root: '.', // project root; default: the config file's directory
    outDir: 'build', // relative to root; `--outDir` / LOOM_BUILD_DIR override it
    entry: './src/bootstrap.ts', // → static/js/spa.js
    styles: ['./public/styles/base.css'], // → static/styles/<basename>.css
    routes: ['/', '/docs'], // one shell each; default ['/']
    define: { __API_URL__: process.env.API_URL ?? '' }, // JSON-encoded
    publicDir: './public/static', // copied to <outDir>/static
    copy: [{ from: './mocks/**/*', to: './mocks' }], // extra copies, `to` relative to outDir
    html: {
        title: (scope) => (scope === '/docs' ? 'Docs' : 'Home'),
        head: () => '<link rel="dns-prefetch" href="https://api.example" />',
        bodyClass: 'theme-dark'
    },
    server: { port: 9092 },
    prerender: {
        /* see Prerendering */
    },
    devtools: 'dev', // 'dev' (default) | 'lazy' | false
    templates: 'precompile', // 'precompile' (default) | 'runtime'
    adapter: vercel(), // from @loom-js/adapter-vercel, see Deploy to Vercel
    esbuild: (options) => options // escape hatch, applied last
}));
```

### Routes and shells

Each route in `routes` gets a shell at `<route>/index.html` (`/` at the root). In production a shell links only its own route's page chunks plus the shared ones, and routes are matched to chunks by name: a chunk belongs to a route when its name starts with that route's scope — `/docs` → `docs-…`, and `/` → `pages-…` by convention (`routeScopeOf`, exported by the plugin). Put a route's page modules in a directory of that name so the bundler's chunk names carry it; a route whose pages are imported statically simply has no route chunks, and that is fine.

CSS follows the same split. A stylesheet owned by one route's modules is cut into a per-route bundle; anything shared stays in the entry stylesheet. Each prod shell links its own route's CSS, and the inlined `window.__ROUTE_ASSETS__` manifest lists every route's bundles for [`createRoutes`](/docs/routing) to load on navigation.

Only route CSS is split. CSS reached through any other `import()` (a lazily loaded component, a module a route page imports lazily) ships in the entry stylesheet, in dev and production alike, so its rules are there at first paint and the component mounts styled with no stylesheet request. Those lazy chunks themselves are never script-tagged by a shell; they load when their `import()` runs.

### HTML

The default shell is a `<head>` with the title, charset and viewport metas, your `html.head` markup, the stylesheets, the route-assets manifest and the scripts, then a `<body>` carrying a `<noscript>` notice, the app-root slot and the state-script slot. Three fields adjust it without replacing it: `title(scope)` per shell, `head(args)` for extra markup at the top of the head, `bodyClass` for a class the prerendered markup needs before the boot runs. `template(args)` replaces the whole thing — it receives the plugin's template args (the classified chunks, the route CSS, the manifest) and must keep both slots, `appRootSlot` and `stateScriptSlot` from `@loom-js/core`, or the prerender phase refuses the shell.

### Defines, copies, server

`define` values are JSON-encoded into the bundle, so strings, numbers and booleans all read back as themselves; the tool adds `__DEV__` from the mode. `publicDir` is copied verbatim to `<outDir>/static`; `copy` takes extra `{ from, to }` pairs, `from` a glob relative to the root and `to` a directory relative to `outDir`. `server.port` (default `3000`) and `server.host` configure `loom dev`.

### Devtools

The prerender bundle names each top-level `const X = component(…)` / `defineElement(…)` after its binding, and gives each exported one a source key, `<module path>#<export name>`, which the [islands entry](#hydration-modes) imports it by. Names show up in render-mode reasons and hole and island ids. An explicit `name` always wins. To keep these out of what the browser loads, a production build bundles twice with the same options and entries: the client build is left alone, and only the second build's prerender bundle is annotated. The same entries give the same css-module class names, so the prerendered markup matches your stylesheets. In development, the one build is annotated only when devtools is on.

`devtools` decides where the [Devtools](/docs/devtools) inspector is available. `'dev'` (the default) wires it into development builds; `'lazy'` into production builds too; `false` never. Where it's available, the tool registers a lazy loader for `@loom-js/devtools` — no route's initial bundle grows, and the code loads only when `loom.devtools.enable()` runs — names your components in the client too, and labels every `const x = activity(…)` or `const x = own(() => activity(…))`, at any depth, after its binding. Source keys never go into client code. An explicit `label` always wins. The default skips both quietly when `@loom-js/devtools` isn't installed; an explicit `'dev'` or `'lazy'` without the package fails the build.

### Templates

The build reads every component template once, at build time, and your bundles ship without core's template reader. That takes 2–3 KB gzip off every page: 2.2 KB on each page of this site, and 3.2 KB on a page with a single island. You write components exactly as before. The build finds each `html` template by the component it belongs to, in your code and in libraries like Pink, and runs the same code on it that core would run in the browser. The parsed markup still becomes DOM in the browser, so `appendEvents` and `globalConfig.token` keep working.

Two kinds of template stop the build, with the file and line:

- **Malformed component syntax**, such as a `<${Card}>` that never closes. Without precompilation this would fail at first render.
- **A template the build can't trace to a component**, usually `html` handed to a helper:

```ts
// Fails the build: `row` gets `html` as an argument.
const row = (html, item) => html`<li>${item}</li>`;
const List = component((html, { items }) => html`<ul>${items.map((item) => row(html, item))}</ul>`);

// Builds: the row is a component of its own.
const Row = component((html, { item }) => html`<li>${item}</li>`);
const List = component((html, { items }) => html`<ul>${items.map((item) => Row({ item }))}</ul>`);
```

`templates: 'runtime'` keeps the reader in your bundles instead. The build still precompiles every template it can trace, and the rest are read in the browser. Malformed syntax fails the build either way.

### The `esbuild` escape hatch

`esbuild(options, { mode })` receives the assembled esbuild options after every tool default and returns what esbuild runs. It is the one place the bundler is named; reach for it when a declarative field does not exist yet, and expect it to be the thing that changes if the engine ever does.

## Prerendering

Configure `prerender` and a production `loom build` renders routes to static HTML with their dehydrated state embedded, so the client boots primed and flash-free. `loom prerender` runs only this phase against an existing `outDir`. A development build and `loom dev` load the same bundle to run `setup` and `artifacts`, but render routes only when you ask (see [In dev](#in-dev)).

The phase has two halves. Yours is a **prerender entry** — a module built as `static/js/prerender` in the same bundle as the client, so CSS-module class names and the core instance match the shipped app (no shell ever loads it). It must export one function, `prerenderRoute(url, window, request)`, which calls [`renderPage`](/docs/server-rendering#renderpage) and returns its markup, [dehydrated state](/docs/dehydrated-state) and dependencies. Anything else it exports is for your hooks:

```ts
// src/prerender.entry.ts
import { renderPage } from '@loom-js/core/server';

import { App } from './app';
import { setApiToken } from './data';

// Build-time data access: point the app's data layer at the real API.
export const configureTransport = (token: string) => setApiToken(token);

// Route enumeration from the data source.
export const listPages = async (): Promise<string[]> => fetchPageSlugs();

// The one required export.
export const prerenderRoute = (
    url: string,
    window: object,
    request: Request,
    options?: { holes: boolean }
) => renderPage(App(), { ...options, request, url, window });
```

A `prerenderRoute` that returns only `{ html, state }` still works. Its routes count as depending on nothing, so they're always `static`.

The tool's half is the pipeline, steered by hooks in the config. Each hook receives the bundle — the entry's exports — so type it to keep the hooks honest:

```ts
// loom.config.ts
import { defineConfig, type PrerenderBundle } from '@loom-js/build';

import { writeFile } from 'node:fs/promises';
import path from 'node:path';

interface Bundle extends PrerenderBundle {
    configureTransport: (token: string) => void;
    listPages: () => Promise<string[]>;
}

export default defineConfig<Bundle>({
    entry: './src/bootstrap.ts',
    routes: ['/', '/docs'],
    prerender: {
        entry: './src/prerender.entry.ts',
        setup: (bundle) => bundle.configureTransport(process.env.TOKEN ?? ''),
        routes: async (bundle) => ['/', ...(await bundle.listPages())],
        meta: (route) =>
            route.startsWith('/docs/') ? { title: `${route.slice(6)} | Docs` } : undefined,
        validate: (route, { html }) => {
            if (!html.includes('<main')) throw new Error(`${route} rendered no main`);
        },
        artifacts: ({ outDir }) =>
            writeFile(path.join(outDir, 'robots.txt'), 'User-agent: *\nAllow: /'),
        files: {
            '/feed.xml': async (bundle) => ({
                body: await bundle.renderFeed(),
                keys: ['posts:listing'],
                type: 'application/rss+xml'
            })
        },
        preloadFonts: true
    }
});
```

- `setup(bundle)` runs once each time the bundle is loaded, before anything else — point data providers at their build-time transport, read a token. Keep inputs only route rendering needs (a results file a page shows) in `routes`, so dev can run without them.
- `routes(bundle)` returns the routes to render. Enumeration is yours, as it is in the hand-rolled loop: a route table, a CMS listing, the filesystem.
- `validate(route, { html, state }, bundle)` throws to fail the build for a route whose output is not what the app expects — a missing title, a resource key absent from the state.
- `meta(route, { html, state }, bundle)` returns the route's own `{ title, description }`. Routes share their section's shell, so without it every `/docs/*` page carries the `/docs` title. The tool writes `title` into `<title>` and `og:title`, and `description` into `<meta name="description">` and `og:description`, escaped. A field you leave out keeps the shell's value, and Open Graph tags are only rewritten where the shell already has them.
- `artifacts({ outDir, bundle, mode })` writes the files you generate from the bundle — sitemaps, feeds, a search index. It runs in every command, after the routes are written when they are rendered. `mode` is the mode the bundle was built in, if you want to skip costly work in dev.
- `files` maps exact paths to functions that render a file from the bundle, as [reactive files](#reactive-files). Use it instead of `artifacts` for a file built from content that changes between deploys.
- `preloadFonts` preloads every `.woff2` the build emitted from the shells' `<head>`; fonts are otherwise only discoverable through CSS `url()`s, which puts their download after first paint.

What the pipeline does with them:

1. Imports the bundle from `outDir`, checks for `prerenderRoute`, and checks each `changeSources` name.
2. Runs `setup`, then `routes`. Routes set to `client` are dropped here.
3. Preserves the pristine shells: the root shell is copied to `shell.html` (the SPA fallback a host rewrites unknown paths to), and a section's shell beside its own `index.html` when that section route is itself rendered. Font preloads go into the shells here.
4. Renders each route against a fresh DOM window into the shell of its longest configured route prefix — `/docs/a` uses the `/docs` shell. The output is sanity-checked (markup present, state parses), the route's [render mode](#render-modes) is selected, and `validate` runs. For a `static` route, `meta` rewrites the head, `injectPrerender` fills the two slots and `<route>/index.html` is written. Other modes write no public file.
5. Renders each of `files` once to check it, then writes `server/manifest.json`, and `server/handler.js` when a route, rule or file renders on request.
6. Runs `artifacts`.

Anything a hook throws fails the build. A route whose data never lands is not an error on its own — `renderToString` serializes what has settled and warns — so `validate` is where you turn "the title must be in the markup" or "this key must be in the state" into a failed build rather than a shipped skeleton. The result is the page shape [Client Hydration](/docs/hydration) expects: markup in the app root, state in the script slot, and a boot that primes then hydrates.

### In dev

Which hooks run where:

| Command | `setup` | `routes`, `validate`, `meta`, render | `artifacts` | `files` |
| --- | --- | --- | --- | --- |
| `loom build` (production), `loom prerender` | ✅ | ✅ | ✅ | checked, served by the handler |
| `loom build --mode development` | ✅ | — | ✅ | written to `outDir` |
| `loom dev` | ✅ | — | ✅ | written to `outDir` |
| `loom dev --prerender` | ✅ | ✅ | ✅ | written to `outDir` |

`loom dev` runs the hooks on start, after every successful rebuild, and when you type `r` and Enter in its terminal. Use `r` when content changed but no source did, such as an edit in your CMS. Runs never overlap: a rebuild that lands mid-run queues one more run. Each run loads a fresh copy of the bundle and re-reads the config, so hook edits take effect on the next run without a restart.

`--prerender` renders every route on each run, so you can watch a prerendered page and its hydration with live reload. It is slower, which is why it is opt-in. Unknown paths still get the pristine root shell. Live reload can fire before a run finishes, so you may see the empty shell once; the next reload shows the rendered page.

In dev, a hook that throws prints a `[loom dev]` warning naming the hook and keeps the server running. Files from the last good run stay in place until a run succeeds. `loom build` and `loom prerender` still fail on the same error.

## Render modes

Every path a build serves has one of four render modes:

| Mode | Rendered | Served |
| --- | --- | --- |
| `static` | At build time | As a file until the next deploy |
| `reactive` | On request, without the visitor's headers or cookies | From the CDN until a resource it read changes |
| `server` | On every request | Never shared |
| `client` | In the browser | The empty shell |

By default the build picks each route's mode from what its render read. Every route `prerender.routes` returns is rendered once without request headers or cookies (the probe), and:

- If it read the visit (a `visit()` header, cookie or query string, or a route's `searchParams`), it's `server`. One file or one cache entry can't vary by visitor.
- Otherwise, if it read resources and the prerender entry exports at least one content source in `changeSources`, it's `reactive`.
- Otherwise it's `static`, as every route was before render modes existed.

The build never picks `client` for an enumerated route. A probe that throws fails the build, just as a prerender failure does.

`render` in the config sets modes yourself:

```ts
export default defineConfig({
    // …
    render: {
        mode: 'auto', // default; or one of the four modes for every route without a rule
        routes: {
            '/docs/*': 'reactive',
            '/account/*': 'server',
            '/editor': 'client'
        }
    }
});
```

A pattern is an exact path, or a prefix ending in `/*` that covers the prefix and everything below it. The longest matching pattern wins. A `server` or `reactive` pattern also covers paths `prerender.routes` doesn't return, such as a docs topic published after the build. Any other path that isn't enumerated gets the shell fallback.

An explicit mode is checked against the probe. A `static` or `reactive` route whose probe read the visit fails the build, naming the route, each read and the component that made it, because its output would be shared between visitors. An explicit `server` is always accepted, and an explicit `client` route is never rendered.

The build prints one line per route and per rule:

```
> / → static (reads no visit input or resources) -> index.html
> /docs/a → reactive (reads page:a, nav:docs)
> /account → server (reads cookie:session in AccountMenu)
> /docs/* → reactive (rule)
```

A reactive route that read no resources is flagged, since nothing but a deploy will refresh it. The same information goes to `server/manifest.json`: each route and pattern with its mode, whether it was `auto` or `explicit`, its shell, and its visit and resource dependencies. Visit values never appear in either, only names.

Component names in reasons come from each component's display name: its `name` option, or its binding name when [devtools](#devtools) wiring is active. An unnamed component reads as `Anonymous`.

### The server handler

When any route or rule is `server` or `reactive`, or any route has a [hole](#holes-and-fragments), the build emits `server/handler.js`, an ES module whose default export has `fetch(request)`. It bundles the prerender entry, your config's `setup`, `meta` and `files`, the shells, the manifest and linkedom, so it needs no `node_modules` at runtime. It runs `setup` once, before its first render or change source.

Because the handler bundles your config, the config's top level runs in the handler too, away from your project's files. Read files inside the hooks that need them, or on first use, rather than at the top of `loom.config.ts`. The same goes for data the handler reads: a client that keeps responses in memory for the life of the process will render old content after a change, so have it fetch on every render.

The handler answers only `server` and `reactive` paths, reactive files, `/_loom/changes/<source>` and `/_loom/fragment/*`. Everything else is a 404, so your host serves static files and the shell fallback itself. Reactive routes are never written as files, because a host serves files before functions.

| Response | `Cache-Control` |
| --- | --- |
| `server` | `private, no-store` |
| `reactive`, and reactive files | `public, max-age=0, s-maxage=31536000`, plus `Cache-Tag` |
| A render that throws (500) | `no-store` |

A `server` render gets the visitor's request. A `reactive` render gets the URL only, so nothing about one visitor ends up in a page the CDN shares. A `server` route always renders whole, without holes. If a reactive render records a visit read outside its holes anyway (on a path no probe covered, for example), the response is served `no-store` and the read is logged, so you can make that route `server`.

## Content changes

A reactive page stays cached until the data it read changes. There are no timers. Your prerender entry exports `changeSources`, one function per content source, and each turns that source's own event (a CMS webhook, say) into the resource keys it changed:

```ts
// src/prerender.entry.ts
export const changeSources = {
    contentful: async (request: Request) => {
        const entry = await request.json();

        return [`page:${entry.fields.slug['en-US']}`, 'nav:docs'];
    },
    shopify: async (request: Request) => [`product:${(await request.json()).id}`]
};
```

Names must match `[a-z0-9-]+`. The handler serves each source at `POST /_loom/changes/<name>`, and only when that source's secret is set in the environment: `LOOM_CHANGES_SECRET_<NAME>`, uppercased with `-` as `_` (`LOOM_CHANGES_SECRET_CONTENTFUL`). Without it the endpoint is a 404. A request without `Authorization: Bearer <secret>` gets a 401 before your function runs. Each source has its own secret, so a leak at one vendor exposes only that endpoint, and you rotate one webhook at a time. Put the secret in the host's runtime environment, never in `define`: it must not end up in the bundle.

An authorized request returns:

```json
{
    "source": "contentful",
    "keys": ["page:a", "nav:docs"],
    "tags": ["loom-…", "loom-ns-…"],
    "routes": ["/docs/a", "/docs/b"]
}
```

`tags` is what to purge at the CDN, and `routes` lists the enumerated routes that read a changed key at build time. The handler purges nothing itself, because purging is a call to your host's API. On Vercel, [the adapter](#deploy-to-vercel) makes that call. On another host, wrap the endpoint, or have a webhook relay call it and then the host. A function that throws returns a 500 and reports nothing.

Each reactive response's `Cache-Tag` comes from its own render: one tag per resource key it read, plus one tag per build. Tags are hashes of the keys, so the same key has the same tag in every build and from every source. A page that reads `page:a` and `product:7` is purged by either source. Above 64 keys, a response tags key namespaces instead (the part before the first `:`), and a change reports each key's namespace tag too.

Map events to keys generously. A source that reports too few keys leaves pages stale until the next deploy. Publishing a new docs topic changes the listing every docs page reads through its nav, so every docs page is purged, which is correct.

### Content versions

Each reactive page carries its content version, a hash of the resource values it read outside its holes. It is sent as the `Loom-Version` response header and written into the page as `<meta name="loom-version">`. Shared fragments carry the header too. A render with the same content has the same version, so a purge that changed nothing a page shows leaves its version alone. [`watchVersion`](/docs/hydration#watching-for-new-content) compares the two to tell an open page that a newer version is served.

### Reactive files

`prerender.files` serves files rendered from content, such as a search index, a feed or `llms.txt`, the way reactive pages are served. Each key is an exact path, and each function returns the `body`, its `type` and the resource `keys` it read:

```ts
files: {
    '/static/search/index.json': async (bundle) => ({
        body: JSON.stringify(await bundle.searchEntries()),
        keys: ['docs:listing', ...(await bundle.topicKeys())],
        type: 'application/json'
    })
}
```

A production build renders each file once, so a file that throws fails the build, and records its keys in the manifest. It writes no file: the handler renders it on request, tags it with its keys and purges it with them. Development builds and `loom dev` write each file into `outDir` after `artifacts`. A path can't be a route, be covered by a `render.routes` pattern, start with `/_loom/`, or be a file the build already writes, because a host serves files before functions.

`loom serve` runs the whole loop locally. It serves files, then the handler, then the root shell, caches reactive responses in memory by path (a `HEAD` is answered from the same entry), and purges the ones whose tags an authorized changes response reports. Point a test webhook at it, publish, and watch exactly the affected pages render again.

## Holes and fragments

A `visit()` read makes a page per-visit, but usually only a small part of it varies: an account menu, a cart badge. The build splits that part out as a hole and caches the rest. It passes `{ holes: true }` as `prerenderRoute`'s fourth argument, and [`renderPage`](/docs/server-rendering#holes) marks the outermost component instance that read the visit. Selection then looks only at what was read outside the holes, so a docs page with a signed-in account menu can still be `static` or `reactive`.

```
> /docs/a → reactive (reads page:a, nav:docs) holes: AccountMenu-0 private (cookie:session), LatestPosts-0 shared
```

The page around the holes is the shell. It's always rendered without the visitor's headers or cookies, and each hole in it becomes an include marker wrapping that hole's anonymous render as fallback. A shell's state script carries only the resources read outside its holes, and a reactive shell's `Cache-Tag` covers only those keys.

Each hole is served at its own fragment URL, `/_loom/fragment/<class>/<id><page path>`, with the page's query string kept. The class depends on what the hole read:

| Class | When | Rendered | `Cache-Control` |
| --- | --- | --- | --- |
| `private` | The hole read a header or cookie | With the visitor's request | `private, no-store` |
| `shared` | Anything else | From the URL alone | `public, max-age=0, s-maxage=31536000`, plus `Cache-Tag` for the keys read inside the hole |

A shared fragment is purged on its own keys, through the same [changes endpoint](#content-changes) as pages: a change to `posts:latest` purges every page's `LatestPosts-0` fragment and no shell. A request that claims `shared` for a hole that reads a cookie is rendered anonymously and served `no-store`, so the class in the URL can't leak anything. A hole id the page no longer renders is a 404, and the stitcher keeps the fallback.

A fragment response is the hole's markup followed by a state script with the resources read inside the hole. Each fragment request renders the whole page and extracts the hole, so a route with more than eight holes is flagged in the report. Put `hole: true` on a shared ancestor to merge them into one.

`render.stitch` picks how markers become content. Every mode writes the same fragment URLs:

| `render.stitch` | Marker written | Stitched by |
| --- | --- | --- |
| `'client'` (default) | `<!--loom-include:URL-->fallback<!--/loom-include-->` | [`hydrate`](/docs/server-rendering#holes), before it renders. Works on any static host. |
| `'ssi'` | An nginx `block` holding the fallback, then `<!--# include virtual="URL" stub="…" -->` | nginx with `ssi on` |
| `'esi'` | `<esi:include src="URL" onerror="continue"/>`, then the fallback in `<esi:remove>` | Varnish, Fastly, Akamai |

When SSI or ESI stitches a page, the hole-state scripts arrive inline and `hydrate` only primes them. If a stitch fails, the fallback stays and the client render replaces it.

`loom serve` stitches like the configured host: it processes SSI and ESI includes before sending a page, and passes client markers through. It caches shared fragments by URL with their tags, and never caches private ones.

## Hydration modes

A route hydrates one of two ways:

- `app` - The whole app boots with [`hydrate`](/docs/hydration), as every route did before islands.
- `islands` - Only the interactive subtrees boot, with [`hydrateIslands`](/docs/hydration#islands). Markup outside them ships no JS.

By default the build chooses per route. It probes each rendered route with `{ islands: true }`, and the route can hydrate as `islands` unless its root instance is interactive. The build then keeps those islands only if they [pay off](#the-islands-decision). A route with no islands and a static root ships no JS at all, whatever that decision is. The exception is a page whose [holes](#holes-and-fragments) the browser stitches: something has to fetch them, so it hydrates as `app`. With `render.stitch` set to `'ssi'` or `'esi'`, the host fills the holes and the page ships no JS. Paths no route enumerates, and `client` routes, always hydrate as `app`.

```ts
export default defineConfig({
    // …
    render: {
        hydrate: {
            mode: 'auto', // default; 'app' turns islands off, 'islands' requires them
            routes: { '/dashboard/*': 'app' }, // same pattern rules as render.routes
            setup: './src/boot-effects.ts', // imported before any island hydrates
            navigation: 'upgrade' // default; 'document' keeps island pages on document loads
        }
    }
});
```

A page that ships no JS doesn't run your app entry either, so analytics or error reporting started there won't cover it. Set the route to `app` if you need them: `routes: { '/legal': 'app' }`.

An explicit `islands` route whose root is interactive fails the build, naming the route, the root's signals and its component. So does one with no islands and browser-stitched holes. An explicit `app` route always hydrates whole.

When the probe finds routes with islands, the build rebuilds the client with one islands entry, `static/js/islands.js`, and renders the routes again, so island chunks share the app's chunks and css-module names. Its registry has a lazy importer for each component the probes found as an island, so a page loads only its own islands' chunks. A build where no route has islands is never rebuilt, and has no islands entry. `setup` and the route renders run twice for an app with islands; `artifacts` runs once. Island chunks are lazy chunks: never script-tagged, with their CSS in the entry stylesheet. `setup` names a module the entry imports first, for boot side effects your app entry runs (configuring core, starting analytics), since island routes don't run the app entry.

The shell of a route with islands scripts the islands entry instead of the app entry, links the same stylesheets, and its state script carries only the resources its islands read. Every shell also lists the build's document routes (every island route, and every `server` route and pattern) in `window.__DOCUMENT_ROUTES__`. Pass that to `createRoutes({ documentRoutes })`, so an SPA page loads those as documents instead of client-rendering a page the build hydrates as islands.

With `navigation: 'upgrade'` (the default), a build with islands also writes the app entry's URL into every shell, as `window.__APP_ENTRY__`, and the islands entry passes it to [`hydrateIslands`](/docs/hydration#hydrateislands) as `upgrade`, so the first in-app navigation from an island page loads the app instead of a document. `navigation: 'document'` leaves it out.

#### The islands decision

Islands can cost more than they save, so under `mode: 'auto'` the build measures them. It compares the islands build with the app-only build it made first, in gzip bytes of the scripts each route loads, and keeps the islands only if all three checks pass:

- **Island routes load less JS** than their app pages did.
- **App routes load no more JS** than they did without islands. Splitting out islands can break shared code into more chunks, which every app route then loads.
- **The first upgrade fits a budget.** With `navigation: 'upgrade'`, the first in-app navigation from an island page fetches the app JS that page didn't load. Hovering or touching a link starts that fetch, so the check asks whether it can finish before the click: at most `render.hydrate.upgradeBudgetKb`, 20 KB by default, about what slow 4G loads in that time. With `navigation: 'document'` this check always passes.

If any check fails, every route the build found islands on hydrates as `app`, and the client is rebuilt without them. Pages with nothing interactive aren't part of the decision, and still ship no JS. One line after the routes gives the decision, with the route that failed by the most:

```text
> hydrate: app (auto: app routes load more JS in an islands build: /app 24.5 KB → 25.8 KB; 1 of 3 checks failed)
```

Routes you set to `islands` yourself, with `mode` or `routes`, skip the checks and keep their islands.

Measuring takes time: any build that finds islands renders its routes twice, whichever way the decision goes. If yours always ends in `app`, setting `mode: 'app'` skips the second render.

#### The report

The report gives each route's hydration mode, its islands, and the JS it loads at boot next to what an app-hydrated page of that route loads: the app entry plus the route's page chunk.

```
> /docs/a → static (no change sources) hydrate: islands (SearchTrigger-0, ThemeToggle-0) (2 island(s), static root), boot JS 8.1 KB vs app 24.5 KB
> /legal → static (reads no visit input or resources) hydrate: islands (nothing interactive), no JS (app 24.5 KB)
> /app → static (reads no visit input or resources) hydrate: app (root App: activity), boot JS 24.5 KB vs app 24.5 KB
```

The manifest's top-level `hydrate` records the decision, with each check's route and figures, and `loom prerender` keeps that decision when it re-renders a build. Each route also has its own `hydrate`: the mode, whether it was `auto` or `explicit`, its islands with source keys and signals, the boundaries that moved to a parent and why, and, for an `app` route, the root's signals. If inference collapses a page you expected to split, the root's signals say what to move into a child, and `island: false` on a component keeps it from being a boundary.

[From app to islands](/docs/hydration#from-app-to-islands) walks through one app's report going from `app` to `islands`. [When islands pay off](/docs/hydration#when-islands-pay-off) explains why that app still hydrates as `app`, and [Limitations](/docs/hydration#limitations) lists what islands can't do.

## Deploy to Vercel

`@loom-js/adapter-vercel` turns the build into a Vercel deployment. Install it and add one line:

```sh
npm i -D @loom-js/adapter-vercel
```

```ts
// loom.config.ts
import { vercel } from '@loom-js/adapter-vercel';
import { defineConfig } from '@loom-js/build';

export default defineConfig({
    adapter: vercel(),
    entry: './src/bootstrap.ts'
});
```

A production `loom build` or `loom prerender` then also writes `.vercel/output`, which Vercel deploys as is. It holds the public files, plus one function when something renders on request. An app whose routes are all `static` with no holes deploys as files only. Development builds, `loom dev` and `loom serve` ignore the adapter. Add `.vercel` to your `.gitignore`.

Requests route as in `loom serve`: a file if there is one, then the function for `server` and `reactive` paths, reactive files, fragments and content changes, then the root shell. Files with a content hash in their name are cached forever.

Vercel's CDN processes neither SSI nor ESI, so `render.stitch` must be `'client'`, the default. Any other value fails the build.

### Project settings

- **Framework preset:** Other.
- **Build command:** your build script, the one that runs `loom build`. Leave the output directory at its default.
- **Node.js version:** 24.x, the version the function runs on.
- **`vercel.json`:** remove `rewrites`. Vercel applies them before the adapter's routes, so a single-page-app rewrite such as `/(.*)` to `/shell.html` would answer every `server` and `reactive` path with the empty shell. Redirects and headers can stay.

To deploy a build from your own machine, run `vercel build` and then `vercel deploy --prebuilt`. `vercel deploy --prebuilt` straight after `loom build` works too, but ignores `vercel.json`.

### Purging on content changes

An authorized `POST /_loom/changes/<source>` purges the changed tags from Vercel's CDN before it answers. Set it up once per [content source](#content-changes):

1. Create a long random secret and add it to the Vercel project as `LOOM_CHANGES_SECRET_<NAME>`, for the Production environment. Redeploy, because a deployment only sees the variables that existed when it was created.
2. In the CMS, add a webhook for publish and unpublish events that sends a `POST` to `https://<your domain>/_loom/changes/<name>` with the header `Authorization: Bearer <secret>`.
3. Publish something and check the webhook's log for a 200. If Vercel refuses the purge, the response is a 502 and nothing was refreshed, so have the CMS retry failed calls.

A purge marks pages as old rather than deleting them. The first visit after a publish still gets the old page, while the new one renders in the background, and later visits get the new one. No visitor waits for a render.

Watch for a CMS that has its own CDN. Its webhook can arrive before that CDN has the new content, and the page then renders from the old content and is cached again, with no later change to purge it. Have the data source read uncached content when it renders on request.

A deployment starts with its enumerated reactive routes cached: the adapter writes each one's build-time render as its first cached response, so no visitor waits for a render after a deploy. Paths only a `reactive` pattern covers, such as a topic published after the deploy, render on their first request. A deployment's cache starts fresh, so a deploy needs no purge.

### Other hosts

An adapter is an object with a `name`, the `stitch` modes its host can serve, and an `adapt(context)` function that runs once, after everything else in a production build. The context has the public `files` (each with whether its name is content-hashed), the `manifest`, the `handlerFile` when there is one, with a `render(path)` function that answers a path through it as an anonymous first request would, the `fallbackShell` for unknown paths, and a `bundle` function that packs a module and its dependencies into one file for Node. `Adapter` and `AdapterContext` are exported from `@loom-js/build`.

The build bundles `loom.config.ts` into the server handler, so an adapter's main module should import only Node builtins. Put code that needs the host's SDK in a separate file and pass it to `bundle`.

## TypeScript

Built in. The app's sources, the prerender entry and `loom.config.ts` itself are TypeScript with no loader step: esbuild transpiles them, and `paths` aliases resolve from the nearest `tsconfig.json`. Transpile only, though — nothing here type-checks. Keep `tsc --noEmit` as a separate script, include `loom.config.ts` in the tsconfig's `include` so it is checked too, and note that the package's typings reference `@types/node`, so `process.env` in the config needs no extra setup.

## Programmatic use

The CLI is a thin layer over exported functions, for a setup that scripts its own build:

```ts
import { build, loadConfig, prerender, resolveConfig } from '@loom-js/build';

const { config, file } = await loadConfig(process.cwd());
const resolved = await resolveConfig(config, { configFile: file, mode: 'production' });

await build(resolved);
```

`dev(resolved, { prerender })` starts the dev server and returns `refresh()` and `stop()`; `serve(resolved, { port })` serves a build and returns its `port` and `stop()`; it needs `configFile` to run the prerender hooks, because each run reloads the config; `prerender(resolved)` runs the phase alone, without the `adapter`; `createBuildOptions(resolved)` returns the final esbuild options for a build that drives esbuild itself.

## Raw esbuild and other bundlers

The shell layer under the tool is its own package, `@loom-js/esbuild-plugin-html-split`: an esbuild plugin that reads the build's metafile and emits one shell per route from a template that sees which chunks are shared, which belong to a route, which are only reached by `import()`, and which CSS each route owns. If you already run esbuild yourself, use it directly — the plugin's README documents its options, the template args and the chunk-classification rules — and the prerender loop in [Server Rendering](/docs/server-rendering) covers the rest.

Outside `loom build`, templates are read in the browser, with no setup: everything works, without the [precompilation](#templates) saving.

Adapters for vite and webpack are planned. The config surface above is deliberately bundler-neutral so they can sit under the same fields.
