// Component annotation: top-level component names and, for exports, source
// keys (`<module>#<export>`) in the prerender build; in the client, names,
// activity labels and the lazy devtools loader only with devtools on.
import type { Loader, Plugin, PluginBuild } from 'esbuild';

import type { DevtoolsSetting } from './config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const DEVTOOLS_PACKAGE = '@loom-js/devtools';
const CORE_DEVTOOLS = '@loom-js/core/devtools';
const REGISTER_MODULE = 'loom-devtools:register';
const SOURCE_FILTER = /\.[cm]?[jt]sx?$/;
// A column-0 declaration bound to a `component(` / `defineElement(` call,
// optionally exported, type-annotated or given generic arguments.
const DECLARATION =
    /^(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]*)?=\s*(?:component|defineElement)\s*[<(]/gm;

// A binding, at any depth, to an `activity(` call — directly or as an
// `own(() => activity(…))` factory. Group 1 is everything before the
// `activity` callee, group 2 the binding name.
const ACTIVITY_DECLARATION =
    /\b((?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]*)?=\s*(?:(?:[\w$]+\.)?own\s*\(\s*\(\s*\)\s*=>\s*)?)activity(?=\s*[<(])/g;
// Declared, not assigned, so it is hoisted above the module's first use.
const LABEL_HELPER = `function __loomLabelActivity(name, create) { return (...args) => __loomNameActivity(create(...args), name); }`;

export interface DevtoolsPluginOptions {
    // The SPA entry module — the one the loader registration rides on.
    entry: string;
    // Whether devtools applies to this build's mode.
    active: boolean;
    root: string;
    setting: DevtoolsSetting;
    // Whether the app set `devtools` itself (a missing package then fails).
    explicit: boolean;
    // The prerender build: every module gets names and source keys.
    sourceKeys?: boolean;
}

/**
 * The binding names a module declares components under (top level only).
 * @param source The module source.
 * @returns The binding names, in source order.
 */
export const componentBindingsOf = (source: string) =>
    Array.from(source.matchAll(DECLARATION), (match) => match[1]!);

// `export { A, B as C }` lists, at any position.
const EXPORT_LIST = /\bexport\s*\{([^}]*)\}(?!\s*from)/g;

/**
 * The export names of a module's component bindings: `export const X = …`
 * and `export { X }` / `export { X as Y }`. A binding exported twice gets
 * every name.
 * @param source The module source.
 * @returns `[binding, export name]` pairs, in source order.
 */
export const exportedComponentsOf = (source: string) => {
    const bindings = new Set(componentBindingsOf(source));
    const exported: [string, string][] = [];

    for (const match of source.matchAll(DECLARATION)) {
        match[0].startsWith('export') && exported.push([match[1]!, match[1]!]);
    }

    for (const [, list] of source.matchAll(EXPORT_LIST)) {
        for (const specifier of list!.split(',')) {
            const [local, alias] = specifier.trim().split(/\s+as\s+/);

            local &&
                bindings.has(local) &&
                exported.push([local, (alias ?? local).trim()]);
        }
    }

    return exported;
};

/**
 * Appends the naming and source-key calls for a module's component bindings.
 * @param source The module source.
 * @param modulePath The module's path from the project root (posix); without
 *      it, no source keys are added.
 * @returns The source with the calls appended, or `undefined` when it
 *      declares no components.
 */
export const injectComponentNames = (source: string, modulePath = '') => {
    const bindings = componentBindingsOf(source);

    if (!bindings.length) {
        return undefined;
    }

    const exported = modulePath ? exportedComponentsOf(source) : [];

    return `${source}\n;import { nameComponent as __loomNameComponent${
        exported.length ? ', sourceComponent as __loomSourceComponent' : ''
    } } from '${CORE_DEVTOOLS}';\n${[
        ...bindings.map(
            (binding) =>
                `__loomNameComponent(${binding}, ${JSON.stringify(binding)});`
        ),
        ...exported.map(
            ([binding, exportName]) =>
                `__loomSourceComponent(${binding}, ${JSON.stringify(`${modulePath}#${exportName}`)});`
        )
    ].join('\n')}\n`;
};

/**
 * Labels a module's bound activities by wrapping each `activity` callee, so
 * nested and `own()` bindings are named without parsing the call.
 * @param source The module source.
 * @returns The rewritten source, or `undefined` when no activity is bound.
 */
export const injectActivityLabels = (source: string) => {
    let found = false;
    const rewritten = source.replace(
        ACTIVITY_DECLARATION,
        (_match, beforeCallee: string, binding: string) => {
            found = true;

            return `${beforeCallee}__loomLabelActivity(${JSON.stringify(binding)}, activity)`;
        }
    );

    return found
        ? `${rewritten}\n;import { nameActivity as __loomNameActivity } from '${CORE_DEVTOOLS}';\n${LABEL_HELPER}\n`
        : undefined;
};

const loaderOf = (filePath: string): Loader => {
    const extension = path.extname(filePath).slice(1);

    return extension === 'mts' || extension === 'cts'
        ? 'ts'
        : extension === 'mjs' || extension === 'cjs'
          ? 'js'
          : (extension as Loader);
};

const modulePathOf = (root: string, filePath: string) =>
    path.relative(root, filePath).split(path.sep).join('/');

const resolves = async (build: PluginBuild, specifier: string, root: string) =>
    !(
        await build.resolve(specifier, {
            kind: 'import-statement',
            resolveDir: root
        })
    ).errors.length;

/**
 * The esbuild plugin behind the `devtools` config key.
 * @param options The resolved devtools setting for this build.
 */
export const devtoolsPlugin = ({
    active,
    entry,
    explicit,
    root,
    setting,
    sourceKeys = false
}: DevtoolsPluginOptions): Plugin => ({
    name: 'loom-devtools',
    setup(build) {
        // Annotation needs core's devtools entry; client modules are only
        // annotated with devtools on.
        let annotate = false;
        let wired = false;
        // The entry as loaded — the config may name it without an extension.
        let entryPath = entry;

        build.onStart(async () => {
            wired = false;

            const hasCore = await resolves(build, CORE_DEVTOOLS, root);

            annotate = hasCore;

            if (!active) {
                return;
            }

            const hasPackage = await resolves(build, DEVTOOLS_PACKAGE, root);

            if (explicit && !(hasCore && hasPackage)) {
                return {
                    errors: [
                        {
                            text: `[loom] \`devtools: ${JSON.stringify(setting)}\` needs ${
                                hasCore
                                    ? DEVTOOLS_PACKAGE
                                    : `${CORE_DEVTOOLS} (upgrade @loom-js/core)`
                            } — install it, or set \`devtools: false\`.`
                        }
                    ]
                };
            }

            wired = hasCore && hasPackage;
            entryPath =
                (
                    await build.resolve(entry, {
                        kind: 'entry-point',
                        resolveDir: root
                    })
                ).path || entry;
        });

        build.onResolve({ filter: /^loom-devtools:register$/ }, () => ({
            namespace: 'loom-devtools',
            path: 'register'
        }));

        build.onLoad({ filter: /.*/, namespace: 'loom-devtools' }, () => ({
            contents: `import { registerDevtools } from '${CORE_DEVTOOLS}';\nregisterDevtools(() => import('${DEVTOOLS_PACKAGE}'));\n`,
            loader: 'js',
            resolveDir: root
        }));

        build.onLoad({ filter: SOURCE_FILTER }, async ({ path: filePath }) => {
            if (
                !annotate ||
                !(wired || sourceKeys) ||
                filePath.endsWith('.d.ts')
            ) {
                return undefined;
            }

            // Nothing in the browser reads source keys.
            const isEntry = wired && filePath === entryPath;
            const source = await readFile(filePath, 'utf8');
            const labeled = wired
                ? (injectActivityLabels(source) ?? source)
                : source;
            const named =
                injectComponentNames(
                    labeled,
                    sourceKeys ? modulePathOf(root, filePath) : undefined
                ) ?? labeled;

            if (named === source && !isEntry) {
                return undefined;
            }

            return {
                contents: `${isEntry ? `import '${REGISTER_MODULE}';\n` : ''}${named}`,
                loader: loaderOf(filePath)
            };
        });
    }
});
