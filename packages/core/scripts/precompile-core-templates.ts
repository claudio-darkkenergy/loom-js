// Precompiles core's own component templates during the package build, so
// core's dist ships them precompiled for every consumer. The app build can't:
// in the dist, `component` is a minified alias from a hashed chunk.
import type { Plugin } from 'rollup';

import { rewriteTemplates } from '../src/precompile';

// Core's own modules that define `component` and `defineElement`.
const CORE_MODULE = /(?:^|\/)(?:component|define-element)$/;

export const precompileCoreTemplates = (): Plugin => ({
    name: 'loom-precompile-core-templates',
    transform(code, id) {
        if (id.includes('node_modules') || !code.includes('`')) {
            return null;
        }

        const { code: rewritten, problems } = rewriteTemplates(
            code,
            this.parse(code),
            { isCoreModule: (specifier) => CORE_MODULE.test(specifier) }
        );

        if (problems.length) {
            this.error(
                problems
                    .map(({ line, text }) => `${id}:${line} ${text}`)
                    .join('\n')
            );
        }

        // Edits keep every line, so the incoming source map still applies.
        return rewritten ? { code: rewritten, map: null } : null;
    }
});
