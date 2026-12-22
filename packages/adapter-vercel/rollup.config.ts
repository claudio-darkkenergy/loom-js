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
        // The config imports this entry, and the build bundles the config into
        // the server handler, so it may import only Node builtins.
        external: [/^node:/],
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
    // The emitted function's runtime, bundled into it from beside the main
    // entry. Only this one reaches Vercel's SDK.
    {
        external: ['@vercel/functions'],
        input: './src/runtime.ts',
        plugins: [
            typescriptRollupPlugin({
                tsconfig: './tsconfig.json'
            }),
            terser({
                keep_fnames: true
            })
        ],
        output: { file: 'dist/runtime.mjs', format: 'es', sourcemap: true }
    },
    // Consolidates all the type definition files into one, then deletes
    // the typings folder.
    {
        input: './dist/typings/index.d.ts',
        output: [{ file: pkg.types, format: 'es' }],
        plugins: [dts(), del({ hook: 'buildEnd', targets: 'dist/typings' })]
    }
] satisfies RollupOptions[];
