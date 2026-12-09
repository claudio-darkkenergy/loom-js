import terser from '@rollup/plugin-terser';
import typescriptRollupPlugin from '@rollup/plugin-typescript';
import { readFileSync, rmSync } from 'fs';
import type { RollupOptions } from 'rollup';
import del from 'rollup-plugin-delete';
import dts from 'rollup-plugin-dts';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));

// Delete old typings to avoid issues
rmSync('dist/index.d.ts', { force: true });

export default [
    // CommonJS (for Node) and ES module (for bundlers) build.
    {
        // Build tooling runs in Node: every dependency stays external.
        external: [
            /^node:/,
            /^@loom-js\//,
            'acorn',
            'esbuild',
            'esbuild-plugin-copy',
            'linkedom'
        ],
        input: './src/index.ts',
        plugins: [
            // Must use its own nested typescript 6 (see .pnpmfile.cjs) — do
            // not pass the workspace's typescript@7 here; it lacks the legacy
            // compiler API.
            typescriptRollupPlugin({
                tsconfig: './tsconfig.json'
            }),
            terser({
                keep_fnames: true
            })
        ],
        output: [
            { file: pkg.module, format: 'es', sourcemap: true },
            { file: pkg.main, format: 'cjs', sourcemap: true }
        ]
    },
    // The `loom dev` worker entry, loaded by path beside the main bundle.
    {
        external: [
            /^node:/,
            /^@loom-js\//,
            'acorn',
            'esbuild',
            'esbuild-plugin-copy',
            'linkedom'
        ],
        input: './src/dev-worker.ts',
        plugins: [
            typescriptRollupPlugin({
                tsconfig: './tsconfig.json'
            }),
            terser({
                keep_fnames: true
            })
        ],
        output: { file: 'dist/dev-worker.mjs', format: 'es', sourcemap: true }
    },
    // The server handler's runtime, bundled into each app's
    // `server/handler.js` from beside the main bundle.
    {
        external: [/^node:/, /^@loom-js\//, 'linkedom'],
        input: './src/handler-runtime.ts',
        plugins: [
            typescriptRollupPlugin({
                tsconfig: './tsconfig.json'
            }),
            terser({
                keep_fnames: true
            })
        ],
        output: {
            file: 'dist/handler-runtime.mjs',
            format: 'es',
            sourcemap: true
        }
    },
    // Consolidates all the type definition files into one, then deletes
    // the typings folder.
    {
        input: './dist/typings/index.d.ts',
        output: [
            {
                // The API names Node globals (`NodeJS.ProcessEnv`); the
                // reference gives consumers — a loom.config.ts included —
                // the node types without their own tsconfig work.
                banner: '/// <reference types="node" />',
                file: pkg.types,
                format: 'es'
            }
        ],
        plugins: [dts(), del({ hook: 'buildEnd', targets: 'dist/typings' })]
    }
] satisfies RollupOptions[];
