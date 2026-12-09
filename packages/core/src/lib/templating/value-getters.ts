import { component } from '../../component';
import type {
    Component,
    ComponentContext,
    PlainObject,
    TemplateTagValue,
    TemplateTransformGetter
} from '../../types';
import { fail } from './compile-component-tags/grammar';
import { markFragmentRegion } from './fragment-regions';
import type {
    ComponentSource,
    PrecompiledTemplate,
    RegionSource,
    ValueSource
} from './types';

// Turns value sources into per-render getters. Runtime and precompiled
// templates both pass through here, so their component props and region
// values come from the same code.

type TemplateCall = (
    template: PrecompiledTemplate | string[],
    ...values: TemplateTagValue[]
) => ComponentContext;

// A region has no single-root guarantee (text, multiple elements), so its
// synthesized component always renders as a rootless fragment.
const makeRegionComponent = (
    { template, values }: RegionSource,
    name: string
) => {
    Array.isArray(template) && markFragmentRegion(template);

    const synth = component<{ values?: TemplateTagValue[] }>(
        (html, { values: regionValues = [] }) =>
            (html as unknown as TemplateCall)(template, ...regionValues),
        { name }
    );

    return { getters: values.map(toGetter), synth };
};

const makeComponentGetter = ({
    children,
    props,
    slots,
    tag: tagIndex
}: ComponentSource): TemplateTransformGetter => {
    const child = children ? makeRegionComponent(children, 'children') : null;
    const slotChildren = slots
        ? slots.map(
              ([name, slotRegion]) =>
                  [
                      name,
                      makeRegionComponent(slotRegion, `slot:${name}`)
                  ] as const
          )
        : null;
    const propGetters = props.map(
        ([name, source]) => [name, toGetter(source)] as const
    );

    return (interpolations) => {
        const tag = interpolations[tagIndex];

        if (typeof tag !== 'function') {
            fail(
                `the component tag value at interpolation #${tagIndex} is not callable`
            );
        }

        const renderChild = (regionChild: NonNullable<typeof child>) =>
            regionChild.synth({
                values: regionChild.getters.map((get) => get(interpolations))
            });
        const tagProps: PlainObject = {};

        propGetters.forEach(([name, get]) => {
            if (name === null) {
                // A spread entry — JS object-spread semantics, so nullish
                // and primitive values are a no-op.
                Object.assign(tagProps, get(interpolations));
            } else {
                tagProps[name] = get(interpolations);
            }
        });

        if (child) {
            tagProps.children = renderChild(child);
        }

        // Assigned after the props loop, so markup-derived regions win over
        // an explicit `slots=` prop — as markup children win over `children=`.
        if (slotChildren) {
            const slotProps: PlainObject = {};

            slotChildren.forEach(([name, regionChild]) => {
                slotProps[name] = renderChild(regionChild);
            });
            tagProps.slots = slotProps;
        }

        return (tag as Component)(tagProps);
    };
};

/** The per-render getter for one value source. */
export const toGetter = (source: ValueSource): TemplateTransformGetter =>
    typeof source === 'number'
        ? (interpolations) => interpolations[source]
        : 'tag' in source
          ? makeComponentGetter(source)
          : () => source.value;
