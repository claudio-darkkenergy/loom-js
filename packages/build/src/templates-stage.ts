// The `templates` source stage: parses with acorn and rewrites component
// templates through core. TypeScript goes to JavaScript first; the rewrite
// keeps every line, so its source map still points at the original.
import { rewriteTemplates } from '@loom-js/core/precompile';
import { parse } from 'acorn';
import { transform } from 'esbuild';

import type { TemplatesSetting } from './config';
import type { SourceStage } from './source-plugin';

const CORE = '@loom-js/core';
const TYPESCRIPT_LOADERS = new Set(['ts', 'tsx']);
const BASE64 =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// The source line a generated line maps to, from a v3 map's `mappings`.
// Lines are 1-based; a line with no mapping keeps its number.
export const originalLineOf = (mappings: string, generatedLine: number) => {
    let sourceLine = 0;
    const lines = mappings.split(';');

    for (let line = 0; line < lines.length; line++) {
        for (const segment of lines[line]!.split(',')) {
            const fields: number[] = [];
            let value = 0;
            let shift = 0;

            for (const char of segment) {
                const digit = BASE64.indexOf(char);

                value += (digit & 31) << shift;

                if (digit & 32) {
                    shift += 5;
                } else {
                    fields.push(value & 1 ? -(value >> 1) : value >> 1);
                    value = 0;
                    shift = 0;
                }
            }

            if (fields.length < 4) {
                continue;
            }

            sourceLine += fields[2]!;

            if (line === generatedLine - 1) {
                return sourceLine + 1;
            }
        }
    }

    return generatedLine;
};

/**
 * The stage that precompiles templates.
 * @param setting The resolved `templates` setting: with `'runtime'`,
 *      templates the rewriter can't trace are left for the runtime reader.
 */
export const templatesStage = (setting: TemplatesSetting): SourceStage => {
    // Per file: the last input and its result, so rebuilds skip unchanged files.
    const cache = new Map<
        string,
        { input: string; result: ReturnType<SourceStage['transform']> }
    >();

    const precompile: SourceStage['transform'] = async (
        { contents, loader },
        filePath
    ) => {
        if (!contents.includes(CORE) || !contents.includes('`')) {
            return undefined;
        }

        let code = contents;
        let mappings: string | undefined;
        let map: string | undefined;

        if (TYPESCRIPT_LOADERS.has(loader)) {
            const output = await transform(contents, {
                format: 'esm',
                loader: loader as 'ts' | 'tsx',
                sourcefile: filePath,
                sourcemap: 'external',
                target: 'esnext'
            });

            code = output.code;
            map = output.map;
            mappings = JSON.parse(output.map).mappings;
        }

        const { code: rewritten, problems } = rewriteTemplates(
            code,
            parse(code, { ecmaVersion: 'latest', sourceType: 'module' }),
            { isCoreModule: (specifier) => specifier === CORE }
        );
        const errors = problems
            .filter(({ kind }) => setting === 'precompile' || kind === 'syntax')
            .map(({ line, text }) => ({
                location: {
                    file: filePath,
                    line: mappings ? originalLineOf(mappings, line) : line
                },
                text: `[loom] ${text}`
            }));

        if (errors.length) {
            return { errors };
        }

        if (rewritten === undefined) {
            return undefined;
        }

        return {
            contents: map
                ? `${rewritten}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(map).toString('base64')}\n`
                : rewritten,
            loader: 'js'
        };
    };

    return {
        name: 'loom-templates',
        transform(input, filePath) {
            const cached = cache.get(filePath);

            if (cached?.input === input.contents) {
                return cached.result;
            }

            const result = precompile(input, filePath);

            cache.set(filePath, { input: input.contents, result });

            return result;
        }
    };
};
