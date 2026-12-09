// Template precompilation entry — `@loom-js/core/precompile`. Build tools run
// the same string stages core runs in the browser, once per template, and
// pass core the result in place of the call-site chunks.
export { precompileTemplate } from './lib/templating/precompile';
export { rewriteTemplates } from './lib/templating/rewrite-templates';
export type {
    EstreeNode,
    RewriteOptions,
    RewriteResult,
    TemplateProblem
} from './lib/templating/rewrite-templates';
export type {
    ComponentSource,
    PrecompiledTemplate,
    RegionSource,
    ValueSource
} from './lib/templating/types';
