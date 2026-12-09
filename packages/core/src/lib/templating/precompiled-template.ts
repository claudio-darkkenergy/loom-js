import type {
    PrecompiledTemplate,
    TemplateReading,
    ValueSource
} from './types';

// The runtime side of precompiled templates: the build emits a
// `PrecompiledTemplate` per template, and the parser reads it back here.

/** Whether a template input was precompiled by the build. */
export const isPrecompiled = (
    input: ArrayLike<string> | PrecompiledTemplate
): input is PrecompiledTemplate => !Array.isArray(input);

/** A precompiled template back in the shape the string stages produce. */
export const inflateTemplate = ({
    attrSlots = [],
    fragment,
    statics,
    table,
    values
}: PrecompiledTemplate): TemplateReading => ({
    attrSlots: new Map(
        attrSlots.map(([gap, name, quote, start]) => [
            gap,
            { name, quote, start }
        ])
    ),
    fragment: !!fragment,
    statics,
    tableContentTokens: table ? new Set(table) : null,
    values: (values as ValueSource[] | undefined) ?? null
});
