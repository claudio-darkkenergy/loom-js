# @loom-js/adapter-vercel

Deploys a [`@loom-js/build`](../build) app to Vercel: static files, pages rendered on request, and CDN purging when content changes.

Pre-1.0: the option surface may still change between minor versions.

## Install

```sh
npm i -D @loom-js/adapter-vercel
```

## Usage

```ts
// loom.config.ts
import { defineConfig } from '@loom-js/build';

import { vercel } from '@loom-js/adapter-vercel';

export default defineConfig({
    adapter: vercel(),
    entry: './src/bootstrap.ts'
});
```

A production `loom build` then also writes `.vercel/output`, which Vercel deploys as is. In the Vercel project, use the "Other" framework preset and Node.js 24.x, and remove any `rewrites` from `vercel.json`: Vercel applies them before the adapter's routes.

[Deploy to Vercel](https://loom-js-docs.vercel.app/docs/build-tool#deploy-to-vercel) covers project settings, content-change webhooks and caching.
