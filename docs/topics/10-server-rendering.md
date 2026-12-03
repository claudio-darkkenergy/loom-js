---
slug: server-rendering
title: Server Rendering
---
Pages don't have to start in the browser: loom can serialize an app to HTML on a server or at build time. This topic covers `renderToString` (async, the go-to), its synchronous sibling `renderToStringSync`, `renderPage` (markup, state and dependencies in one call), reading the request with `visit()`, holes, and what makes off-browser rendering safe.

## Rendering off-browser

`renderToString` renders an app to an HTML string outside the browser — at request time (SSR) or build time (SSG/prerender). It runs the **exact same render path** the client does, against an injected DOM implementation, so server and client markup cannot drift. loom never imports the DOM implementation itself; you supply a DOM window (we recommend [linkedom](https://github.com/WebReflection/linkedom) — small, fast, purpose-built for this).

**Inclusion** `import { renderToString } from '@loom-js/core/server';`

## renderToString

`renderToString(app: ContextFunction, options)` - The go-to render (async). Renders `app` against the injected DOM, waits on the settlement signal (`settled()`) — so `createRoutes` route pages, `lazyImport` content & async activity data serialize in place, however long they take — & resolves the document body's `innerHTML`. Concurrent calls are safely serialized internally.

- `options.window` - The DOM to render against, e.g. `parseHTML(...).window` from linkedom. Use a fresh window per render — never share one across concurrent renders.
- `options.url?: string` - The request URL. Installed as the window's `location`, so `locationEffect` & `createRoutes` match the requested path. Defaults to `options.request.url`.
- `options.request?: Request` - The request the page is rendered for. `visit()` reads its headers and cookies. Without it, every header and cookie read returns `undefined`.
- `options.maxWait?: number` - Upper bound in ms (default `4000`) on the settlement wait — symmetric with `hydrate`'s `maxWait`. On expiry the render serializes whatever has landed & a framework console warning names the still-pending count. `Infinity` disables the bound. Ignored by `renderToStringSync`.

**Quick Example**

```ts
import { readFile } from 'node:fs/promises';

import { renderToString } from '@loom-js/core/server';
import { parseHTML } from 'linkedom';

import { App } from '@app/app';

export const handleRequest = async (request: Request) => {
    // One window per render (per request, or per page when prerendering).
    const { window } = parseHTML('<html><body></body></html>');
    const markup = await renderToString(App(), {
        url: request.url,
        window
    });

    // Inject the markup into your HTML shell however you like — here, a
    // served shell file carrying an <!--app--> placeholder.
    const shellTemplate = await readFile('./shell.html', 'utf8');

    return shellTemplate.replace('<!--app-->', markup);
};
```

The shell is an ordinary HTML file you own — the placeholder marks where the app lands, and the script tag loads the same client bundle that will take the page over:

```html
<!doctype html>
<html>
    <head>
        <title>My app</title>
        <script defer src="/client.js" type="module"></script>
    </head>
    <body>
        <div id="page-content"><!--app--></div>
    </body>
</html>
```

`handleRequest` is fetch-shaped, so it wires into any modern server runtime — a serverless function, a framework that speaks `Request`/`Response` (Hono, SvelteKit-style adapters), or Node's `http` via a small adapter. And the client entry — a separate, browser-only module — boots on top of the served markup:

```ts
// bootstrap.ts — the browser entry `/client.js` is bundled from. Note the
// import arrows: this module and the server handler both import the shared
// `@app/app` component module (import-safe off-browser, no DOM at module
// scope); neither imports the other. Only the shell's script tag loads this
// file, in the browser — where `document` is the native global, the real
// page parsed from the HTML the server sent.
import { hydrate } from '@loom-js/core';

import { App } from '@app/app';

hydrate({ app: App(), root: document.querySelector('#page-content') });
```

[App Structure](/docs/app-structure) covers where these modules live and which may import which.

The full loop, then: serve `handleRequest`'s HTML, and `/client.js` takes it over — keeping top-level `document` access in the browser-only entry, never in modules the server imports — `hydrate`'s own semantics (the settle-and-swap, its gates) are [Client Hydration](/docs/hydration)'s subject.

That's the go-to path — settlement-gated, so async content serializes in place. Sometimes you don't want to wait at all.

## renderToStringSync

`renderToStringSync(app: ContextFunction, options)` - The synchronous primitive: whatever has rendered when the app's synchronous work completes is what serializes (the naming follows Node's `readFile`/`readFileSync` pairing). Right for route-less renders — fragments, email/OG markup, component snapshot tests. A route-table app serializes only its shell/fallback here, since page importers cannot settle inside a synchronous pass. Same `options`.

## renderPage

`renderPage(app: ContextFunction, options)` - Renders a page and resolves `{ html, state, dependencies }`. `html` is what `renderToString` returns, `state` is what `serializeState(dehydrate(window))` returns, and `dependencies` lists what the render read. It takes the same `options` as `renderToString`, plus `holes` (see [Holes](#holes)).

- `dependencies.visit` - Every `visit()` header, cookie and query-string read, and every `searchParams` read from a route value, as `{ name, component }`: `header:accept-language`, `cookie:session` or `search`, with the display name of the component that read it. Names are lowercased.
- `dependencies.resources` - Every `resource(key, …)` call as `{ key, component }`, whether the key was fetched, in flight, cached or primed.

Values are never recorded, only names and keys. Both lists are deduplicated. `loom build` uses them to choose each route's render mode: a page that reads the visit can't be shared between visitors, and a page's resource keys say which content changes make it stale.

```ts
import { renderPage } from '@loom-js/core/server';
import { parseHTML } from 'linkedom';

import { App } from '@app/app';

export const prerenderRoute = (
    url: string,
    window: Window,
    request?: Request,
    options?: { holes?: boolean }
) => renderPage(App(), { ...options, request, url, window });
```

`loom build` passes `{ holes: true }` as the fourth argument. Spread it into `renderPage` so the build can split per-visit subtrees out of a page.

## Reading the request with visit()

`visit()` - Returns a view of the current visit. It's exported from `@loom-js/core`, and works on the server and in the browser.

- `path` - The visited path. Not recorded as a dependency, because the route already is the path.
- `searchParams` - The query string as `URLSearchParams`.
- `header(name)` - A request header. Always `undefined` in the browser, which has no request headers.
- `cookie(name)` - A cookie's value: the request's `cookie` header on a server render, `document.cookie` in the browser.

```ts
const Greeting = component((html) => {
    const locale = visit().header('accept-language') ?? 'en';

    return html`<p>${greetingFor(locale)}</p>`;
});
```

A server render given a `request` reads that request. Reads are recorded even when they return `undefined`, because the read is what makes the page per-visit.

Values read through `visit()` stay on the server. Loom never writes a header or cookie into the dehydrated state or the markup by itself. A value only reaches the client when your code renders it or loads it through `resource`. In the browser, `header()` is `undefined`, so a component that renders a header needs a fallback, or should load what it derives from the header through `resource`, so the client primes the server's value instead of re-deriving it.

Reads are attributed to the component whose render, life-cycle handler or activity transform made them. A transform read is attributed when it runs before the transform's first `await`. Reads outside `visit()` and `resource` (for example, app code reading the `Request` object directly) aren't recorded.

## Holes

One `visit()` read anywhere on a page makes the whole page per-visit. A hole limits that to the subtree that actually varies. With `holes: true`, `renderPage` finds the outermost component instance that read the visit, marks its markup with comments (`<!--loom-hole:AccountMenu-0-->` … `<!--/loom-hole:AccountMenu-0-->`), and reports it:

- `holes` - Each hole in document order, as `{ id, component, visit, resources }`. `visit` and `resources` are the reads made by the hole's instance and everything inside it. The `id` is the component's display name and its index among holes of that name (`AccountMenu-0`).
- `shell` - The reads made outside every hole.

Everything outside a hole read nothing from the visit, so its markup is the same for every visitor. `loom build` caches that part and serves each hole from its own fragment URL (see [Build Tool](/docs/build-tool#holes-and-fragments)). Without `holes: true`, the markup is exactly what `renderToString` returns.

How a hole is chosen:

- The outermost instance that read `visit()` is the hole, and everything inside it belongs to it. Two readers that don't contain each other are two holes.
- The app's root instance is never a hole. If it reads the visit, the page isn't split.
- `component(template, { hole: true })` makes every instance a hole, whether or not it read the visit. Use it to merge the holes below it into one, or to cache a subtree on its own resource keys.
- `component(template, { hole: false })` never makes the instance a hole. Its reads count as its parent's.

```ts
const AccountMenu = component(
    (html) => html`<nav>${visit().cookie('session') ? UserMenu() : SignIn()}</nav>`,
    { name: 'AccountMenu' }
);
```

On a page that renders `AccountMenu`, `AccountMenu-0` is a hole, and the rest of the page can be cached.

The build renders the page around a hole without the visitor's headers or cookies, so each hole also has an anonymous version: `AccountMenu` rendered for a signed-out visitor. That version is the hole's fallback, shown when the real one can't be fetched. When a hole's real content depends on a header or an HttpOnly cookie the browser can't read, load what it derives from that value through `resource` inside the hole. The hole's fragment carries those resources, and `hydrate` primes them before rendering, so the client render matches the server's.

`hydrate` stitches holes itself. Before rendering, it fetches each include marker the page carries, swaps the fragment in for the fallback, and primes the resources from each fragment's state script. Fetches share `maxWait`, and a failed one keeps the fallback, which the client render then replaces. A page with no holes boots exactly as before.

## Choosing a DOM implementation

Any window-shaped DOM implementation can back a server render — loom touches only standard surface (document parsing, `importNode`, tree walking, per-window `customElements`), templates parse per document, and the server test suite continuously verifies [linkedom](https://github.com/WebReflection/linkedom), [jsdom](https://github.com/jsdom/jsdom), and [Happy DOM](https://github.com/capricorn86/happy-dom) — including any mix of them in one process. **linkedom stays the recommendation**: small, fast, and purpose-built for exactly this. jsdom is heavier but the most spec-complete, and a natural fit when your server tests already run on it:

```ts
import { JSDOM } from 'jsdom';

export const handleRequest = async (request: Request) => {
    // Only the window creation changes — one fresh window per render,
    // same contract as linkedom.
    const { window } = new JSDOM('<html><body></body></html>');

    // …the rest is identical to the linkedom handler above.
};
```

One honest boundary: jsdom's `window.location` is spec-unforgeable, so the `url` render option cannot replace it. Loom's own routing (`createRoutes`, `locationEffect`, `watchRoute`) resolves the `url`-derived location regardless — but anything in the render path that bypasses loom and reads `window.location` itself (a third-party script, a canonical-URL or absolute-link helper) sees jsdom's default `about:blank` and builds wrong URLs. If your render path has code like that, construct the window at the request URL instead: `new JSDOM(html, { url: request.url })`.

## Semantics worth knowing

- `renderToString` gates on [the settlement signal](/docs/activities#the-settlement-signal): framework-tracked async work — activity transforms, route pages, lazy imports — serializes; async work outside a transform (a raw `fetch` in a `watch` callback, a `setTimeout`) is invisible to the signal & belongs to the client — boot it with `hydrate` (see [Client Hydration](/docs/hydration)) to make the takeover invisible.
- `onCreated`, `onBeforeRender` & `onRendered` fire as usual; `onMounted` & `onUnmounted` never fire on the server — they describe a live, observed browser document (see [Components](/docs/components)).
- Custom elements need no server-side wiring: each injected window has its own `customElements` registry, so core replays every `defineElement` registration into it automatically — including registrations made at module scope, before any window existed.
- Importing `@loom-js/core` off-browser is safe - browser-coupled state (router location, history listeners) initializes lazily on first use.
- Nothing extra ships to the browser: the server entry is a separate export, & the server-side DOM implementation (e.g. linkedom) is your dependency, not loom's.

## Prerendering (SSG)

Prerendering an app at build time runs through `renderToString` — one render per page, against a fresh injected window:

```ts
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { renderToString } from '@loom-js/core/server';
import { parseHTML } from 'linkedom';

import { App } from '@app/app';

// Enumeration is yours: loom renders URLs, it doesn't discover them. List
// every page — from your route table, a CMS listing, or the filesystem.
const routes = ['/', '/docs/intro', '/docs/activities'];

// The bundler's emitted shell already links the hashed client bundle, so
// reusing it keeps scripts & styles wired without hand-maintenance.
const shell = await readFile('./dist/index.html', 'utf8');

for (const route of routes) {
    // A fresh window per page — renders must not share state.
    const { window } = parseHTML('<html><body></body></html>');
    // Render the same App the browser boots: the router matches `url`,
    // imports that route's page, & settlement holds the render until the
    // page's tracked content lands.
    const markup = await renderToString(App(), {
        url: `https://example.com${route}`,
        window
    });
    const outDir = path.join('./dist', route);

    await mkdir(outDir, { recursive: true });
    await writeFile(
        path.join(outDir, 'index.html'),
        shell.replace('<!--app-->', markup)
    );
}
```

Serve `./dist` statically and every listed route is a real page. Two notes close the loop: an app *without* a route table prerenders the same way by rendering the page component directly with its data (`renderToString(Page(content), …)` — the shape the App Initialization example shows); and each emitted page boots through the same `hydrate` entry as the SSR shell above — with [Dehydrated State](/docs/dehydrated-state) carrying the build-time data so hydration never refetches.
