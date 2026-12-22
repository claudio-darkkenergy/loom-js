import { build as esbuildBuild } from 'esbuild';

import { withAdapter } from './adapter';
import type { ResolvedConfig } from './config';
import { createBuildOptions } from './esbuild-options';
import { buildsIslands, islandsEntrySource } from './islands-entry';
import { loadBundle, prerender, runArtifacts, runSetup } from './prerender';
import { bundlePrerender } from './prerender-build';
import { rm } from 'node:fs/promises';
import path from 'node:path';

// The client build; in production with `prerender`, then the annotated
// prerender bundle over it, from the same entries.
const bundleClient = async (config: ResolvedConfig, islandsEntry?: string) => {
    await rm(config.outDir, { force: true, recursive: true });
    await esbuildBuild(createBuildOptions(config, islandsEntry));

    if (config.mode === 'production' && config.prerender) {
        await bundlePrerender(config, islandsEntry);
    }
};

const buildOutput = async (config: ResolvedConfig) => {
    await bundleClient(config);

    if (!config.prerender) {
        return;
    }

    if (config.mode === 'production') {
        await prerender(config, {
            rebuild: buildsIslands(config)
                ? (sources) =>
                      bundleClient(
                          config,
                          sources.length
                              ? islandsEntrySource(
                                    sources,
                                    config.root,
                                    config.render.hydrate.setup &&
                                        path.resolve(
                                            config.root,
                                            config.render.hydrate.setup
                                        ),
                                    config.render.hydrate.navigation ===
                                        'upgrade'
                                )
                              : undefined
                      )
                : undefined
        });

        return;
    }

    const bundle = await loadBundle(config.outDir);

    await runSetup(config, bundle);
    await runArtifacts(config, bundle);
};

/**
 * One production (or development) build: wipes `outDir`, bundles, emits the
 * shells, then — when `prerender` is configured — runs the full prerender
 * phase in production, or only `setup` and `artifacts` in development. When
 * the probe finds island routes, the client is rebuilt with an islands entry
 * for exactly those components and the routes render again; when the `auto`
 * hydration decision rejects them, it is rebuilt once more without them. A
 * build with no island routes is never rebuilt. In production the config's
 * `adapter` runs last.
 */
export const build = withAdapter(buildOutput);
