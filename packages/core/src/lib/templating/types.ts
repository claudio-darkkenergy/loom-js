import type {
    ComponentContextPartial,
    TemplateRoot,
    TemplateRootArray,
    TemplateTagValue,
    Unsubscriber
} from '../../types';
import type { AttrSlots } from './attr-slot-markers';

// How a dynamic path applies its value: a text node, a standard attribute,
// a dom-event listener, the `$attrs`/`$on`/`$props` specials, or any other
// `$name` (a custom-element prop, else a plain attribute).
export type SlotKind =
    'attr' | 'attrs' | 'custom' | 'event' | 'on' | 'props' | 'text';

// One dynamic path of a template, classified once per template and document.
export interface PlanEntry {
    kind: SlotKind;
    // The attribute or event name, `$` stripped; empty for a text path.
    name: string;
    // Index into `TemplatePlan.steps` of the node this path updates.
    node: number;
    // The custom-element prop name a `custom` path sets.
    prop?: string;
}

// A template's dynamic wiring, shared by every instance: one entry per dynamic
// path, and the steps to each dynamic node from the one before it in document
// order (the clone for the first): parent hops, sibling hops, child indexes.
export interface TemplatePlan {
    entries: PlanEntry[];
    steps: number[][];
}

// What a kind keeps per instance: the owned text node of a text slot, the
// binding unsubscriber of a bound attribute, the listener of an event slot,
// or the per-key registry of `$attrs` bindings / `$on` listeners.
export type SlotState =
    | EventListenerOrEventListenerObject
    | Map<string, EventListenerOrEventListenerObject | Unsubscriber>
    | Text
    | Unsubscriber;

// The per-instance state of one dynamic path: its live node (or node list
// after a list render), the value last applied, and the kind's state.
export interface Slot {
    node: TemplateRoot | TemplateRootArray;
    state: SlotState | undefined;
    value: TemplateTagValue;
}

// Applies a value to a slot; one per kind, shared by every instance.
export type SlotApplier = (
    slot: Slot,
    entry: PlanEntry,
    value: TemplateTagValue,
    ctx: ComponentContextPartial,
    index: number
) => void;

// Where a derived slot's value comes from: an interpolation index, a constant
// from a static prop, or a compiled component element. Plain data, so the
// build can emit it.
export type ValueSource = ComponentSource | number | { value: string | true };

// A children or named-slot region: its template and the sources of its values.
export interface RegionSource {
    template: PrecompiledTemplate | string[];
    values: ValueSource[];
}

// A component element: the tag's interpolation index, its props in order (a
// `null` name spreads), and its children and named-slot regions.
export interface ComponentSource {
    children?: RegionSource;
    props: [string | null, ValueSource][];
    slots?: [string, RegionSource][];
    tag: number;
}

// What the string stages read from a template's text, before any document.
// `values` is `null` when the interpolations pass through unchanged.
export interface TemplateReading {
    attrSlots: AttrSlots;
    fragment: boolean;
    statics: readonly string[];
    tableContentTokens: ReadonlySet<number> | null;
    values: ValueSource[] | null;
}

/**
 * A template read at build time: a `TemplateReading` as plain data. Attribute
 * slots are `[gap, name, quote, start]`; `table` lists the table-content
 * token gaps and is present only for table markup.
 */
export interface PrecompiledTemplate {
    attrSlots?: [number, string, string, number][];
    fragment?: true;
    statics: string[];
    table?: number[];
    values?: ValueSource[];
}
