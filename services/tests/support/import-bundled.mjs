import * as esbuild from 'esbuild';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const servicesRoot = fileURLToPath(new URL('../../', import.meta.url));

// Replaces packages with inline sources, keyed by import specifier.
const stubPackages = (stubs) => ({
    name: 'stub-packages',
    setup(build) {
        build.onResolve({ filter: /^[^./]/ }, ({ path: specifier }) =>
            specifier in stubs
                ? { namespace: 'stub', path: specifier }
                : undefined
        );
        build.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({
            contents: stubs[args.path],
            loader: 'js'
        }));
    }
});

/**
 * Bundles a services module in memory and imports the result. Node can't
 * import the sources directly: they name `.ts` files with `.js` specifiers.
 */
export const importBundled = async (file, { stubs = {} } = {}) => {
    const { outputFiles } = await esbuild.build({
        absWorkingDir: servicesRoot,
        // The AWS SDK's CommonJS dependencies call `require` for builtins.
        banner: {
            js: "import { createRequire } from 'node:module'; const require = createRequire('file:///');"
        },
        bundle: true,
        entryPoints: [path.join(servicesRoot, file)],
        format: 'esm',
        logLevel: 'silent',
        platform: 'node',
        plugins: [stubPackages(stubs)],
        write: false
    });
    const source = Buffer.from(outputFiles[0].contents).toString('base64');

    return import(`data:text/javascript;base64,${source}`);
};
