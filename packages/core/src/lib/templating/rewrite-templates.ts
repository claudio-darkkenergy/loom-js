// Finds each component's `html` template in a parsed module and rewrites it
// into a call passing its precompiled form, keeping every line in place. The
// caller parses, so core needs no parser of its own.
import { precompileTemplate } from './precompile';

// The render function's argument index per core export.
const RENDER_ARGUMENT: Record<string, number> = {
    component: 0,
    defineElement: 1
};
const TEMPLATE_CONSTANT = '__loomTemplate';

/**
 * A template the rewrite couldn't precompile, with its 1-based line.
 * `syntax`: malformed template syntax. `untraced`: a tagged template whose
 * tag is a function parameter that isn't a component's `html`.
 */
export interface TemplateProblem {
    kind: 'syntax' | 'untraced';
    line: number;
    text: string;
}

export interface RewriteResult {
    // The rewritten source; `undefined` when nothing changed.
    code?: string;
    problems: TemplateProblem[];
}

export interface RewriteOptions {
    // Whether an import specifier provides core's `component` and
    // `defineElement` — `'@loom-js/core'` for apps.
    isCoreModule: (specifier: string) => boolean;
}

/** An ESTree node with `start`/`end` offsets, as acorn and rollup emit. */
export interface EstreeNode {
    [field: string]: any;
    end: number;
    start: number;
    type: string;
}

interface Scope {
    // Names declared in this scope, and which of them are parameters.
    names: Set<string>;
    params: Set<string>;
    parent: Scope | null;
    // On a render function's scope: its `html` parameter's name.
    htmlName?: string;
    // On the module scope: the local names of core imports, by export.
    imports?: Map<string, string>;
    namespaces?: Set<string>;
}

interface Edit {
    end: number;
    start: number;
    text: string;
}

const isNode = (value: unknown): value is EstreeNode =>
    !!value && typeof (value as EstreeNode).type === 'string';

const forEachChild = (node: EstreeNode, visit: (child: EstreeNode) => void) => {
    for (const key of Object.keys(node)) {
        const child = node[key];

        Array.isArray(child)
            ? child.forEach((item) => isNode(item) && visit(item))
            : isNode(child) && visit(child);
    }
};

const isFunction = (node: EstreeNode) =>
    node.type === 'ArrowFunctionExpression' ||
    node.type === 'FunctionExpression' ||
    node.type === 'FunctionDeclaration';

// Every name a binding pattern declares.
const patternNames = (
    pattern: EstreeNode | null,
    names: string[] = []
): string[] => {
    switch (pattern?.type) {
        case 'Identifier':
            names.push(pattern.name);
            break;
        case 'ObjectPattern':
            pattern.properties.forEach((property: EstreeNode) =>
                patternNames(
                    property.type === 'RestElement'
                        ? property.argument
                        : property.value,
                    names
                )
            );
            break;
        case 'ArrayPattern':
            pattern.elements.forEach((element: EstreeNode | null) =>
                patternNames(element, names)
            );
            break;
        case 'RestElement':
            patternNames(pattern.argument, names);
            break;
        case 'AssignmentPattern':
            patternNames(pattern.left, names);
            break;
    }

    return names;
};

// The names a block-like body declares directly; with `hoistVar` (a function
// or module body), also every `var` below it, short of nested functions.
// Function declarations are block-scoped, as modules are strict.
const declaredIn = (statements: EstreeNode[], hoistVar: boolean) => {
    const names: string[] = [];
    const visit = (node: EstreeNode, top: boolean) => {
        switch (node.type) {
            case 'FunctionDeclaration':
            case 'ClassDeclaration':
                top && node.id && names.push(node.id.name);
                return;
            case 'ArrowFunctionExpression':
            case 'FunctionExpression':
            case 'ClassExpression':
                return;
            case 'ImportDeclaration':
                node.specifiers.forEach((specifier: EstreeNode) =>
                    names.push(specifier.local.name)
                );
                return;
            case 'VariableDeclaration':
                (top || (hoistVar && node.kind === 'var')) &&
                    node.declarations.forEach((declarator: EstreeNode) =>
                        patternNames(declarator.id, names)
                    );
                break;
        }

        hoistVar && forEachChild(node, (child) => visit(child, false));
    };

    statements.forEach((statement) => visit(statement, true));

    return names;
};

const resolve = (scope: Scope | null, name: string): Scope | null => {
    for (let current = scope; current; current = current.parent) {
        if (current.names.has(name)) {
            return current;
        }
    }

    return null;
};

// The core export a callee names, if it resolves to a core import.
const coreExportOf = (callee: EstreeNode, scope: Scope) => {
    if (callee.type === 'Identifier') {
        const owner = resolve(scope, callee.name);

        for (const [exportName, local] of owner?.imports ?? []) {
            if (local === callee.name) {
                return exportName;
            }
        }
    } else if (
        callee.type === 'MemberExpression' &&
        !callee.computed &&
        callee.object.type === 'Identifier' &&
        resolve(scope, callee.object.name)?.namespaces?.has(callee.object.name)
    ) {
        return callee.property.name as string;
    }

    return undefined;
};

const newlinesIn = (text: string) => '\n'.repeat(text.split('\n').length - 1);

/**
 * Precompiles a module's component templates.
 * @param source The module's JavaScript.
 * @param program The module's ESTree program, with `start`/`end` offsets.
 * @param options Which import specifiers are core.
 * @returns The rewritten source and any templates it couldn't precompile.
 */
export const rewriteTemplates = (
    source: string,
    program: EstreeNode,
    { isCoreModule }: RewriteOptions
): RewriteResult => {
    const lineOf = (offset: number) =>
        source.slice(0, offset).split('\n').length;
    const moduleScope: Scope = {
        imports: new Map(),
        names: new Set(declaredIn(program.body, true)),
        namespaces: new Set(),
        params: new Set(),
        parent: null
    };

    for (const node of program.body as EstreeNode[]) {
        if (
            node.type !== 'ImportDeclaration' ||
            !isCoreModule(node.source.value)
        ) {
            continue;
        }

        for (const specifier of node.specifiers as EstreeNode[]) {
            const imported =
                specifier.imported?.name ?? specifier.imported?.value;

            if (specifier.type === 'ImportNamespaceSpecifier') {
                moduleScope.namespaces!.add(specifier.local.name);
            } else if (
                specifier.type === 'ImportSpecifier' &&
                imported in RENDER_ARGUMENT
            ) {
                moduleScope.imports!.set(imported, specifier.local.name);
            }
        }
    }

    const edits: Edit[] = [];
    const constants: string[] = [];
    const problems: TemplateProblem[] = [];
    const renderFunctions = new Map<EstreeNode, string>();

    const rewrite = (node: EstreeNode) => {
        const { expressions, quasis } = node.quasi as EstreeNode;
        const chunks = (quasis as EstreeNode[]).map(
            (quasi) => quasi.value.cooked as string | null | undefined
        );

        if (chunks.some((chunk) => chunk == null)) {
            problems.push({
                kind: 'syntax',
                line: lineOf(node.start),
                text: 'a template with an invalid escape sequence cannot be precompiled'
            });
            return;
        }

        let precompiled;

        try {
            precompiled = precompileTemplate(chunks as string[]);
        } catch (error) {
            problems.push({
                kind: 'syntax',
                line: lineOf(node.start),
                text: (error as Error).message
            });
            return;
        }

        const name = `${TEMPLATE_CONSTANT}${constants.length}`;
        const values = expressions as EstreeNode[];
        // The static spans around the interpolations, tag end to template end.
        const bounds = [
            node.tag.end as number,
            ...values.flatMap((value) => [value.start, value.end]),
            node.end
        ];

        constants.push(`${name}=${JSON.stringify(precompiled)}`);

        for (let index = 0; index < bounds.length; index += 2) {
            const [start, end] = [bounds[index]!, bounds[index + 1]!];
            const isFirst = index === 0;
            const isLast = index === bounds.length - 2;
            const text = isFirst
                ? `(${name}${isLast ? ')' : ', '}`
                : isLast
                  ? ')'
                  : ', ';

            edits.push({
                end,
                start,
                text: text + newlinesIn(source.slice(start, end))
            });
        }
    };

    const walk = (node: EstreeNode, scope: Scope): void => {
        let inner = scope;

        if (isFunction(node)) {
            const params = node.params.flatMap((param: EstreeNode) =>
                patternNames(param)
            );
            const body: EstreeNode[] =
                node.body.type === 'BlockStatement' ? node.body.body : [];

            inner = {
                htmlName: renderFunctions.get(node),
                names: new Set([
                    ...params,
                    ...declaredIn(body, true),
                    ...(node.type === 'FunctionExpression' && node.id
                        ? [node.id.name]
                        : [])
                ]),
                params: new Set(params),
                parent: scope
            };
            node.params.forEach((param: EstreeNode) => walk(param, inner));

            return node.body.type === 'BlockStatement'
                ? body.forEach((child) => walk(child, inner))
                : walk(node.body, inner);
        }

        switch (node.type) {
            case 'BlockStatement':
            case 'StaticBlock':
                inner = {
                    names: new Set(declaredIn(node.body, false)),
                    params: new Set(),
                    parent: scope
                };
                break;
            case 'SwitchStatement':
                inner = {
                    names: new Set(
                        declaredIn(
                            node.cases.flatMap(
                                (switchCase: EstreeNode) =>
                                    switchCase.consequent
                            ),
                            false
                        )
                    ),
                    params: new Set(),
                    parent: scope
                };
                break;
            case 'ForStatement':
            case 'ForInStatement':
            case 'ForOfStatement': {
                const head = node.init ?? node.left;

                if (head?.type === 'VariableDeclaration') {
                    inner = {
                        names: new Set(declaredIn([head], false)),
                        params: new Set(),
                        parent: scope
                    };
                }
                break;
            }
            case 'CatchClause':
                inner = {
                    names: new Set(patternNames(node.param)),
                    params: new Set(),
                    parent: scope
                };
                break;
            case 'CallExpression': {
                const exportName = coreExportOf(node.callee, scope);
                const render =
                    exportName !== undefined &&
                    exportName in RENDER_ARGUMENT &&
                    node.arguments[RENDER_ARGUMENT[exportName]!];

                render &&
                    isFunction(render) &&
                    render.params[0]?.type === 'Identifier' &&
                    renderFunctions.set(render, render.params[0].name);
                break;
            }
            case 'TaggedTemplateExpression': {
                if (node.tag.type !== 'Identifier') {
                    break;
                }

                const owner = resolve(scope, node.tag.name);

                if (
                    owner &&
                    owner.htmlName === node.tag.name &&
                    owner.params.has(node.tag.name)
                ) {
                    rewrite(node);
                } else if (owner?.params.has(node.tag.name)) {
                    problems.push({
                        kind: 'untraced',
                        line: lineOf(node.start),
                        text: `\`${node.tag.name}\` here is not a component's \`html\`, so this template can't be precompiled — render it from a component, or set \`templates: 'runtime'\` in loom.config.ts`
                    });
                }
                break;
            }
        }

        forEachChild(node, (child) => walk(child, inner));
    };

    walk(program, moduleScope);

    if (!edits.length) {
        return { problems };
    }

    // Constants go after any directive prologue, on its line, so a component
    // rendered while the module evaluates finds them and no line moves.
    const hasShebang = source.startsWith('#!');
    let prologueEnd = hasShebang ? source.indexOf('\n') : 0;

    for (const statement of program.body as EstreeNode[]) {
        if (statement.directive === undefined) {
            break;
        }

        prologueEnd = statement.end;
    }

    let code = source;

    edits
        .sort((left, right) => right.start - left.start)
        .forEach(({ end, start, text }) => {
            code = code.slice(0, start) + text + code.slice(end);
        });

    const separator = prologueEnd && !hasShebang ? ';' : '';

    code = `${code.slice(0, prologueEnd)}${separator}const ${constants.join(',')};${code.slice(prologueEnd)}`;

    return { code, problems };
};
