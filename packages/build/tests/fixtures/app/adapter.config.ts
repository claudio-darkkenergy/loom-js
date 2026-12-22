import { defineConfig, type LoomConfig } from '@loom-js/build';

import base from './loom.config';
import { appendFile } from 'node:fs/promises';

// The fixture with an adapter that logs each run, for the CLI tests.
export default defineConfig(async (env) => ({
    ...((await (base as (configEnv: typeof env) => LoomConfig)(
        env
    )) satisfies LoomConfig),
    adapter: {
        adapt: async ({ fallbackShell }) => {
            await appendFile(
                process.env.LOOM_TEST_ADAPTER_LOG!,
                `${fallbackShell}\n`
            );

            if (process.env.LOOM_TEST_ADAPTER_THROW) {
                throw new Error('disk full');
            }
        },
        name: 'logger',
        stitch: ['client']
    }
}));
