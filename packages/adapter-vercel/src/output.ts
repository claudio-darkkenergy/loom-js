// Writes `.vercel/output`, a Build Output API version 3 directory.
import type { AdapterContext } from '@loom-js/build';

import { writeJson } from './json-file';
import { FUNCTION_NAME, vercelRoutes } from './routes';
import { seedReactiveRoutes } from './seed';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NODE_RUNTIME = 'nodejs24.x';

// `runtime.mjs` ships beside this module in `dist/`.
const distDir = () => path.dirname(fileURLToPath(import.meta.url));

const copyPublicFiles = async (
    { files, outDir }: AdapterContext,
    staticDir: string
) => {
    const directories = new Set(
        files.map(({ path: file }) => path.dirname(file))
    );

    await mkdir(staticDir, { recursive: true });

    for (const directory of directories) {
        await mkdir(path.join(staticDir, directory), { recursive: true });
    }

    await Promise.all(
        files.map(({ path: file }) =>
            copyFile(path.join(outDir, file), path.join(staticDir, file))
        )
    );
};

const writeFunction = async (
    { bundle }: AdapterContext,
    handlerFile: string,
    functionDir: string
) => {
    await mkdir(functionDir, { recursive: true });
    await bundle({
        contents: [
            `import { createVercelHandler } from './runtime.mjs';`,
            `import handler from ${JSON.stringify(handlerFile)};`,
            `export default createVercelHandler({ handler });`
        ].join('\n'),
        outFile: path.join(functionDir, 'index.mjs'),
        resolveDir: distDir()
    });
    await writeJson(path.join(functionDir, '.vc-config.json'), {
        handler: 'index.mjs',
        launcherType: 'Nodejs',
        runtime: NODE_RUNTIME,
        shouldAddHelpers: false,
        supportsResponseStreaming: true
    });
};

/**
 * Replaces `<root>/.vercel/output` with the build. The rest of `.vercel`,
 * such as the project link, is left alone.
 * @param context What the build hands an adapter.
 */
export const writeOutput = async (context: AdapterContext) => {
    const { fallbackShell, files, handlerFile, manifest, root } = context;
    const outputDir = path.join(root, '.vercel/output');

    await rm(outputDir, { force: true, recursive: true });
    await copyPublicFiles(context, path.join(outputDir, 'static'));

    if (handlerFile) {
        await writeFunction(
            context,
            handlerFile,
            path.join(outputDir, `functions/${FUNCTION_NAME}.func`)
        );
        await seedReactiveRoutes(context, path.join(outputDir, 'functions'));
    }

    await writeJson(path.join(outputDir, 'config.json'), {
        routes: vercelRoutes({
            fallbackShell,
            files,
            hasFunction: !!handlerFile,
            manifest
        }),
        version: 3
    });
};
