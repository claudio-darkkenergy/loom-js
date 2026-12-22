// The adapter `loom.config.*` imports. The build bundles the config into the
// server handler, so nothing here may import more than Node builtins.
import type { Adapter } from '@loom-js/build';

import { writeOutput } from './output';

/**
 * Deploys the build to Vercel: `adapter: vercel()` writes `.vercel/output`,
 * which Vercel deploys as is.
 */
export const vercel = (): Adapter => ({
    adapt: writeOutput,
    name: 'vercel',
    // Vercel's CDN processes neither SSI nor ESI includes.
    stitch: ['client']
});
