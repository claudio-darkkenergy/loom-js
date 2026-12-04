import type {
    ComponentContextPartial,
    Placement,
    TemplateRoot,
    TemplateRootArray
} from '../types';
import { getDocument } from './dom';

// Mount the `componentNode`.
export const mount = (
    root: Element = getDocument().body,
    componentNode: ComponentContextPartial | TemplateRoot | TemplateRootArray,
    placement: Placement = 'replace'
) => {
    const doMount = (nodeOrNodes: TemplateRoot | TemplateRootArray) => {
        const templateRootArray = Array.isArray(nodeOrNodes)
            ? nodeOrNodes
            : [nodeOrNodes];

        switch (placement) {
            case 'append':
                root.append(...templateRootArray);
                break;
            case 'prepend':
                root.prepend(...templateRootArray);
                break;
            default:
                // Ensure the root element is empty.
                root.replaceChildren(...templateRootArray);
        }
    };

    if (componentNode.hasOwnProperty('root')) {
        const ctx = componentNode as ComponentContextPartial;
        ctx.root && doMount(ctx.root);
    } else {
        doMount(componentNode as TemplateRoot | TemplateRootArray);
    }
};

/**
 * Replaces the nodes between two sibling comments with `nodes`, in one
 * operation. The comments stay.
 * @param start The opening comment.
 * @param end The closing comment, a later sibling of `start`.
 * @param nodes The nodes to place between them.
 */
export const mountBetween = (
    start: Comment,
    end: Comment,
    nodes: TemplateRoot | TemplateRootArray
) => {
    const range = getDocument().createRange();
    const fragment = getDocument().createDocumentFragment();

    range.setStartAfter(start);
    range.setEndBefore(end);
    fragment.append(...(Array.isArray(nodes) ? nodes : [nodes]));
    range.deleteContents();
    range.insertNode(fragment);
};
