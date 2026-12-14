# Notes

## 1.1 Spike (Dec 11)

Docs app built with `render.hydrate.mode: 'auto'` (local config flip, not committed), served with `loom serve`, local API running.

- **Shared core chunk:** `static/js/islands.js` and `static/js/spa.js` both import `chunk-6NNVLTDA.js`, the client's only core chunk. The other core copy (`chunk-5VYAP4IH.js`) is imported only by `static/js/prerender.js`, the annotated prerender closure.
- **Manual upgrade on `/`** (puppeteer, headless): `history.pushState(null, '', '/docs/routing')`, then `import('/static/js/spa.js')`.
    - the root swapped to the Routing topic with the side nav, about 1.1 s after the push (no throttling, cache cold, topic fetched from the API);
    - a window marker set before the push survived, and the only document request was the initial load of `/`;
    - back rendered `/` client-side, with the marker still set;
    - no console messages or page errors.

D3 and D4 hold.

## 4.1 Docs routes in an islands build (Dec 11)

Docs topics load 56.9 KB gzip in an islands build against 54.8 KB in an app build (21 scripts against 18). Raw bytes grow by 3.5 KB: about 0.8 KB is extra import/export statements from finer chunking, and the rest is island runtime code.

- **Island runtime in the shared core chunk.** Core ships as a single module (`dist/index.mjs`). Tree shaking keeps the exports any entry uses, so `hydrateIslands` and the upgrade end up in the core chunk that the islands entry and the app entry share, and app pages load them too. The app build's core chunk has neither. Splitting them out means core shipping more than one module, which is out of scope here.
- **Page chunk tag dropped from app shells (fixed).** `pruneAppScripts` kept only the app entry's static closure, so docs shells lost their `docs-*.js` tag and fetched the page chunk later than in an app build. It now keeps the section's page chunks (`appRouteOf`). This doesn't change bytes.

## 4.2 Measurements (Dec 11)

Docs app built twice from this branch: `mode: 'app'`, and `mode: 'auto'` with upgrade. Served with `loom serve` and the local API. Headless Chrome, 4× CPU, cache off, median of 5, gzip of every script the page loads.

| Route             | app: boot JS | app: script ms | auto: boot JS | auto: script ms |
| ----------------- | ------------ | -------------- | ------------- | --------------- |
| `/`               | 42.4 KB (12) | 36             | 34.9 KB (14)  | 12              |
| `/benchmarks`     | 44.0 KB (12) | 39             | 34.6 KB (12)  | 11              |
| `/docs/routing`   | 54.8 KB (18) | 52             | 56.9 KB (21)  | 51              |
| `/docs/hydration` | 54.8 KB (18) | 48             | 56.9 KB (21)  | 51              |

Report lines now match: `/` reports 34.9 KB against an app figure of 41.9 KB, which includes the `pages-*.js` chunk.

Clicking the "Get started" CTA on `/` through to the Getting Started h1:

- **`app`:** 1030 ms, an SPA navigation;
- **`auto` with upgrade:** 1251 ms, no document load and no page errors.

Both are dominated by the topic's data fetch (about 900 ms against the local API, started about 40 ms after the click). The upgrade adds about 220 ms, which is the app code loading after the click. A document load of the same topic shows its prerendered h1 at DOMContentLoaded, about 209 ms.
