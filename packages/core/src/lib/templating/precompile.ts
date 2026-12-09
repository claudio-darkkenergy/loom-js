import { markFragmentRegion } from './fragment-regions';
import { readTemplate } from './read-template';
import type {
    PrecompiledTemplate,
    RegionSource,
    TemplateReading,
    ValueSource
} from './types';

// Build-time only: turns a template's chunks into the data the runtime reads
// back with `inflateTemplate`. Regions are precompiled as the runtime would
// read them — marked fragment, then through the same string stages.

const precompileRegion = ({ template, values }: RegionSource): RegionSource => {
    const statics = template as string[];

    markFragmentRegion(statics);

    return {
        template: toPrecompiled(readTemplate(statics)),
        values: values.map(precompileSource)
    };
};

const precompileSource = (source: ValueSource): ValueSource =>
    typeof source === 'number' || !('tag' in source)
        ? source
        : {
              ...source,
              ...(source.children && {
                  children: precompileRegion(source.children)
              }),
              ...(source.slots && {
                  slots: source.slots.map(
                      ([name, region]) =>
                          [name, precompileRegion(region)] as [
                              string,
                              RegionSource
                          ]
                  )
              })
          };

const toPrecompiled = ({
    attrSlots,
    fragment,
    statics,
    tableContentTokens,
    values
}: TemplateReading): PrecompiledTemplate => ({
    ...(attrSlots.size > 0 && {
        attrSlots: Array.from(
            attrSlots,
            ([gap, { name, quote, start }]): [
                number,
                string,
                string,
                number
            ] => [gap, name, quote, start]
        )
    }),
    ...(fragment && { fragment: true as const }),
    statics: [...statics],
    ...(tableContentTokens && { table: [...tableContentTokens] }),
    ...(values && { values: values.map(precompileSource) })
});

/**
 * Reads a template at build time with the same string stages the runtime
 * uses, and returns the result as plain data.
 * @param chunks The template's cooked static strings.
 */
export const precompileTemplate = (
    chunks: readonly string[]
): PrecompiledTemplate => toPrecompiled(readTemplate(chunks));
