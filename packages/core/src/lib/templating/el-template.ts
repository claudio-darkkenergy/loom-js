import { VOID_TAG } from './compile-component-tags/grammar';
import { TABLE_CONTENT_SCOPE, TABLE_TAG } from './table-tags';
import type { PrecompiledTemplate } from './types';

const ATTRIBUTES = ['$attrs', '$click', '$on', 'class', 'id', 'style'];

/**
 * A tag's template for `el()`, already read. The tag is only known at
 * runtime, so no build sees it, and its shape is fixed: attribute slots,
 * then children.
 */
export const elTemplate = (tag: string): PrecompiledTemplate => {
    const isVoid = VOID_TAG.test(tag);
    const statics = ATTRIBUTES.map(
        (name, gap) => `${gap ? ' ' : `<${tag} `}${name}=`
    ).concat(isVoid ? [' />'] : ['>', `</${tag}>`]);

    return {
        attrSlots: ATTRIBUTES.map((name, gap) => [
            gap,
            name,
            '',
            statics[gap]!.length - name.length - 1
        ]),
        statics,
        ...(TABLE_TAG.test(tag) && {
            table: !isVoid && TABLE_CONTENT_SCOPE.test(tag) ? [6] : []
        })
    };
};
