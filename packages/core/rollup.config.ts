import terser from '@rollup/plugin-terser';
import typescriptRollupPlugin from '@rollup/plugin-typescript';
import { readFileSync, rmSync } from 'fs';
import del from 'rollup-plugin-delete';
import dts from 'rollup-plugin-dts';

import { precompileCoreTemplates } from './scripts/precompile-core-templates';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));

// Delete old typings to avoid issues
for (const typings of [
    'dist/devtools.d.ts',
    'dist/freshness.d.ts',
    'dist/index.d.ts',
    'dist/islands.d.ts',
    'dist/precompile.d.ts',
    'dist/server.d.ts'
]) {
    rmSync(typings, { force: true });
}

// Shared by the browser (`.`), server (`./server`) and devtools
// (`./devtools`) entries.
const jsPlugins = () => [
    // so Rollup can convert TypeScript to JavaScript.

    // Must use its own nested typescript 6 (see .pnpmfile.cjs) — do not pass

    // the workspace's typescript@7 here; it lacks the legacy compiler API.
    typescriptRollupPlugin({
        tsconfig: './tsconfig.json'
    }),
    // After TypeScript, so it reads JavaScript.
    precompileCoreTemplates(),
    terser({
        format: { preserve_annotations: true },
        keep_fnames: true
    })
];

const rollupConfig = [
    // CommonJS (for Node) and ES module (for bundlers) build.
    // Both package entries build from ONE config so rollup code-splits their
    // shared modules into a common chunk. That is load-bearing, not an
    // optimization: `lib/dom`'s render-scoped window (and the lifecycle/
    // element-registration stores) must be the same module instance whether
    // reached via `.` or `./server` — separate bundles would give the server
    // entry its own dead copy of that state.
    {
        input: {
            devtools: './src/devtools.ts',
            freshness: './src/freshness.ts',
            index: './src/index.ts',
            islands: './src/islands.ts',
            precompile: './src/precompile.ts',
            server: './src/server.ts'
        },
        plugins: jsPlugins(),
        output: [
            {
                chunkFileNames: 'chunks/[name]-[hash].mjs',
                dir: 'dist',
                // No bare side-effect imports of shared chunks: the package
                // is `sideEffects: false`, so bundlers warn and drop them.
                hoistTransitiveImports: false,
                entryFileNames: '[name].mjs',
                format: 'es',
                sourcemap: true
            },
            {
                chunkFileNames: 'chunks/[name]-[hash].js',
                dir: 'dist',
                // No bare side-effect imports of shared chunks: the package
                // is `sideEffects: false`, so bundlers warn and drop them.
                hoistTransitiveImports: false,
                entryFileNames: '[name].js',
                format: 'cjs',
                sourcemap: true
            }
        ]
    },
    // Consolidates all the type defintion files into 1 per entry,
    // & then deletes the root typings folder & defintion files.
    {
        input: './dist/typings/index.d.ts',
        output: { file: pkg.exports['.'].types, format: 'es' },
        plugins: [dts()]
    },
    {
        input: './dist/typings/devtools.d.ts',
        output: { file: pkg.exports['./devtools'].types, format: 'es' },
        plugins: [dts()]
    },
    {
        input: './dist/typings/freshness.d.ts',
        output: { file: pkg.exports['./freshness'].types, format: 'es' },
        plugins: [dts()]
    },
    {
        input: './dist/typings/islands.d.ts',
        output: { file: pkg.exports['./islands'].types, format: 'es' },
        plugins: [dts()]
    },
    {
        input: './dist/typings/precompile.d.ts',
        output: { file: pkg.exports['./precompile'].types, format: 'es' },
        plugins: [dts()]
    },
    {
        input: './dist/typings/server.d.ts',
        output: { file: pkg.exports['./server'].types, format: 'es' },
        // The delete must ride the LAST dts config — earlier configs still
        // read from dist/typings.
        plugins: [dts(), del({ hook: 'buildEnd', targets: 'dist/typings' })]
    }
];

export default rollupConfig;
