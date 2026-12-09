import { canDebug, config } from './config';
import {
    _lifeCycles,
    getShareableContext,
    isContextFunction
} from './lib/context';
import { getDocument, getWindow } from './lib/dom';
import {
    createDiagnosticSubject,
    formatDiagnostic
} from './lib/globals/diagnostic-format';
import { loomConsole } from './lib/globals/loom-console';
import { deepDiffObject, isObject } from './lib/helpers';
import { isWithinHydratingRoot } from './lib/hydrating-roots';
import { applySlot, compilePlan, createSlots } from './lib/templating';
import { joinStatics } from './lib/templating/attr-slot-markers';
import { layoutNodes, recordLayout } from './lib/templating/node-tracking';
import {
    inflateTemplate,
    isPrecompiled
} from './lib/templating/precompiled-template';
// Imported by path — not via the templating barrel — to avoid a barrel cycle
// (the string stages import `component`, which imports this module).
import { readTemplate } from './lib/templating/read-template';
import { isFragmentRoot } from './lib/templating/root-form';
import type {
    PrecompiledTemplate,
    TemplatePlan,
    TemplateReading
} from './lib/templating/types';
import { toGetter } from './lib/templating/value-getters';
import type {
    ComponentContext,
    ComponentContextPartial,
    PlainObject,
    TemplateRoot,
    TemplateRootArray,
    TemplateTagValue,
    TemplateTransformGetter
} from './types';

// Set by the build tool when it precompiles every template; undefined anywhere
// else. Selecting the stages through it lets the build drop them.
declare const __LOOM_PRECOMPILED_TEMPLATES__: boolean | undefined;

const readRuntimeTemplate =
    typeof __LOOM_PRECOMPILED_TEMPLATES__ !== 'undefined' &&
    __LOOM_PRECOMPILED_TEMPLATES__
        ? null
        : readTemplate;

// A template the build didn't precompile, in a build without the stages.
const failRuntimeTemplate = (): never => {
    throw new Error(
        "[loom] This template was not precompiled, and this build has no runtime template reader. Render it from a component, or set `templates: 'runtime'` in loom.config.ts."
    );
};

/** A template as the parser receives it: a call site's chunks, or precompiled. */
export type TemplateInput =
    PrecompiledTemplate | TemplateStringsArray | string[];

// Component Template Cache Store — keyed by input identity (call-site chunks,
// a region's chunks or a precompiled constant, all stable for the process).
// The compile plan is shared across documents.
interface TemplateDocumentCacheEntry {
    // Per document, so injected windows render in one process and a server
    // window's fragments release with its document (`WeakMap`). Normalized
    // by `compilePlan`: token text split, dynamic attributes stripped.
    fragment: DocumentFragment;
    // The template's root form — a property of the statics, so it is
    // classified once per parse.
    isFragment: boolean;
    plan: TemplatePlan;
}

const templateCacheStore = new Map<
    TemplateInput,
    {
        documentCache: WeakMap<Document, TemplateDocumentCacheEntry>;
        // One per derived slot; `null` when interpolations pass through.
        getters: TemplateTransformGetter[] | null;
        reading: TemplateReading;
    }
>();
/**
 * The compiled plan an instance's template renders with in `document`.
 * @param ctx A component context that has rendered.
 * @param document The document it rendered in.
 */
export const planOf = (ctx: ComponentContextPartial, document: Document) =>
    ctx.chunks
        ? templateCacheStore
              .get(ctx.chunks as TemplateInput)
              ?.documentCache.get(document)?.plan
        : undefined;

// Component Instance Context Store
const instanceContextStore = new WeakSet<ComponentContextPartial>();

// Whether a re-render's interpolation differs from the one its slot holds.
const hasSlotValueChanged = (
    oldValue: TemplateTagValue,
    newValue: TemplateTagValue
) => {
    switch (true) {
        // Handle DOM Nodes.
        case oldValue instanceof getWindow().Node &&
            newValue instanceof getWindow().Node:
            return !(oldValue as Node).isSameNode(newValue as Node);
        // Handle `ContextFunction`s.
        case isContextFunction(oldValue) && isContextFunction(newValue):
            return true;
        // Handle object literals.
        case isObject(oldValue) && isObject(newValue):
            return deepDiffObject(
                oldValue as PlainObject,
                newValue as PlainObject
            );
        // Handle primitives & everything else using strict comparison.
        default:
            return oldValue !== newValue;
    }
};

export function htmlParser(
    this: ComponentContextPartial,
    chunks: TemplateInput,
    ...interpolations: TemplateTagValue[]
) {
    const ctx = this as ComponentContext;
    let cacheEntry = templateCacheStore.get(chunks);

    // This only runs once per component "definition" (`TaggedTemplate`.)
    if (!cacheEntry) {
        // The string stages' output: read back from the build's data, or
        // read from the chunks now.
        const reading = isPrecompiled(chunks)
            ? inflateTemplate(chunks)
            : readRuntimeTemplate
              ? readRuntimeTemplate(chunks)
              : failRuntimeTemplate();

        cacheEntry = {
            documentCache: new WeakMap(),
            getters: reading.values && reading.values.map(toGetter),
            reading
        };
        templateCacheStore.set(chunks, cacheEntry);
    }

    const { documentCache, getters, reading } = cacheEntry;
    const { attrSlots, statics, tableContentTokens } = reading;
    const currentDocument = getDocument();
    let documentEntry = documentCache.get(currentDocument);

    // This runs once per (definition, document) — each document parses the
    // template against its own realm. Attribute slots parse as valueless
    // marker attributes.
    if (!documentEntry) {
        let fragment: DocumentFragment;

        if (tableContentTokens) {
            // Template-element parsing preserves table-part roots, and
            // table-content tokens become comment markers (safe from foster
            // parenting) that `compilePlan` swaps back for text nodes.
            const templateElement = currentDocument.createElement(
                'template'
            ) as HTMLTemplateElement;

            templateElement.innerHTML = joinStatics(
                statics,
                attrSlots,
                (chunkIndex) =>
                    tableContentTokens.has(chunkIndex)
                        ? `<!--${config.TOKEN}-->`
                        : config.TOKEN
            );
            fragment = templateElement.content;
        } else {
            // Creates a `DocumentFragment` using the component HTML template as its context (children.)
            fragment = currentDocument
                .createRange()
                .createContextualFragment(
                    joinStatics(statics, attrSlots, () => config.TOKEN)
                );
        }

        // Cache this document's parse of the template. The root form is read
        // before the plan normalizes the fragment.
        documentEntry = {
            fragment,
            isFragment: reading.fragment || isFragmentRoot(fragment),
            plan: compilePlan(fragment, attrSlots)
        };
        documentCache.set(currentDocument, documentEntry);
    }

    // Apply the cached plan to this render's raw interpolations — the plan is
    // static, the derived values are not. Without a plan, both pass through.
    const values = getters
        ? getters.map((get) => get(interpolations))
        : interpolations;
    const {
        fragment,
        isFragment: isTemplateFragment,
        plan: templatePlan
    } = documentEntry;

    const instanceAnchor =
        (Array.isArray(ctx.root) ? ctx.root[0]?.parentElement : ctx.root) ??
        null;

    // Runs only once per component "instance", while its root node or node-list is "alive".
    // "Alive" = attached to the document, or inside a pending hydrate
    // render's deliberately detached tree.
    if (
        ctx.chunks !== chunks ||
        !instanceContextStore.has(ctx) ||
        !(
            getDocument().contains(instanceAnchor) ||
            isWithinHydratingRoot(instanceAnchor)
        )
    ) {
        // The live fragment - the `DocumentFragment`
        // which will contain all the live nodes which will exist in the DOM.
        // The cached fragment is per document (see `templateCacheStore`), so
        // this clone never crosses documents; `importNode` stays as the
        // spec-neutral spelling of "clone into this document".
        const liveFragment = currentDocument.importNode(fragment, true);

        ctx.chunks = chunks;

        // Update the context root with the latest nodes.
        if (isTemplateFragment) {
            ctx.fragment = true;
            ctx.root = Array.from(liveFragment.childNodes) as TemplateRootArray;
        } else {
            ctx.layout &&= undefined;
            ctx.root = liveFragment.firstElementChild as TemplateRoot;
        }

        // Creation hook
        _lifeCycles.creation(ctx);
        // Pre-render hook
        _lifeCycles.preRender(ctx);
        // Wire each dynamic path to its live node, then apply every value.
        ctx.slots = createSlots(templatePlan, liveFragment);

        if (isTemplateFragment) {
            ctx.layout = recordLayout(
                liveFragment,
                ctx.slots,
                templatePlan.entries
            );
        }

        ctx.slots.forEach((slot, i) => {
            slot.value = values[i];
            applySlot(slot, templatePlan.entries[i]!, slot.value, ctx, i);
        });

        // Top-level slots replaced their placeholders.
        isTemplateFragment && (ctx.root = layoutNodes(ctx));

        // setParentOnContext(ctx);
        instanceContextStore.add(ctx);
    } else {
        const canDebugUpdates = canDebug('updates');

        // Pre-render hook
        _lifeCycles.preRender(ctx);
        canDebugUpdates &&
            loomConsole.groupCollapsed(
                ...formatDiagnostic({
                    event: 'updating',
                    scope: 'updates',
                    subject: ctx.key
                        ? createDiagnosticSubject('component', String(ctx.key))
                        : undefined
                }),
                getShareableContext(ctx)
            );

        let hasApplied = false;

        // Apply the slots whose values changed.
        ctx.slots.forEach((slot, i) => {
            const value = values[i];

            canDebugUpdates &&
                loomConsole.info({ newValue: value, oldValue: slot.value });

            if (hasSlotValueChanged(slot.value, value)) {
                slot.value = value;
                applySlot(slot, templatePlan.entries[i]!, value, ctx, i);
                hasApplied = true;
            }
        });

        // A top-level slot may have changed its nodes.
        hasApplied && ctx.layout && (ctx.root = layoutNodes(ctx));

        canDebugUpdates &&
            loomConsole.info('completed', getShareableContext(ctx));
        canDebugUpdates && loomConsole.groupEnd();
    }

    // Pre-render hook
    _lifeCycles.postRender(ctx);

    return ctx;
}
