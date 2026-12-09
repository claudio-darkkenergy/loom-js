import { scanAttrSlots } from './attr-slot-markers';
import { collapseWhitespace } from './collapse-whitespace';
import { scanComponentTags } from './compile-component-tags/scan-tags';
import { isFragmentRegion } from './fragment-regions';
import { scanTableScope } from './table-scope';
import type { TemplateReading } from './types';

/**
 * Runs the string stages on a template's chunks: compiles component-element
 * syntax, collapses formatting whitespace, and scans table scope and
 * attribute slots. They read text only, so the build can run them too.
 */
export const readTemplate = (chunks: readonly string[]): TemplateReading => {
    const scanned = scanComponentTags(chunks);
    const statics = collapseWhitespace(scanned ? scanned.chunks : chunks);
    const tableScope = scanTableScope(statics);

    return {
        attrSlots: scanAttrSlots(statics),
        fragment: isFragmentRegion(chunks),
        statics,
        tableContentTokens: tableScope.hasTableMarkup
            ? tableScope.tableContentTokens
            : null,
        values: scanned ? scanned.values : null
    };
};
