import { component } from '../component';
import { VOID_TAG } from '../lib/templating/compile-component-tags/grammar';
import { elTemplate } from '../lib/templating/el-template';
import type { PrecompiledTemplate } from '../lib/templating/types';
import type { Component, ComponentContext, TemplateTagValue } from '../types';

// Plain HTML tags as component values, wherever element syntax needs an
// element as a value. Memoized for correctness: templates cache by identity,
// so each tag owns one stable template or re-renders would never reuse DOM.
const tagComponents = new Map<string, Component>();
export const el = (tagName: string): Component => {
    const tag = tagName.toLowerCase();
    let tagComponent = tagComponents.get(tag);

    if (!tagComponent) {
        const isVoid = VOID_TAG.test(tag);
        const template = elTemplate(tag);

        tagComponent = component(
            (html, { attrs, children, className, id, on, onClick, style }) => {
                const values: TemplateTagValue[] = [
                    attrs,
                    onClick,
                    on,
                    className,
                    id,
                    style
                ];

                if (!isVoid) {
                    values.push(children);
                }

                return (
                    html as unknown as (
                        tagTemplate: PrecompiledTemplate,
                        ...tagValues: TemplateTagValue[]
                    ) => ComponentContext
                )(template, ...values);
            },
            { name: `<${tag}>` }
        );
        tagComponents.set(tag, tagComponent);
    }

    return tagComponent;
};
