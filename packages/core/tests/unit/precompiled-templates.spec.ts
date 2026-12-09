// Parity between runtime and precompiled templates: each fixture renders once
// through the call-site chunks and once through `precompileTemplate`'s data,
// and both must read, render, serialize and hydrate the same.
import { expect } from '@esm-bundle/chai';

import {
    type ContextFunction,
    type TemplateTagValue,
    activity,
    component,
    hydrate,
    init
} from '../../src';
import { elTemplate } from '../../src/lib/templating/el-template';
import { markFragmentRegion } from '../../src/lib/templating/fragment-regions';
import { inflateTemplate } from '../../src/lib/templating/precompiled-template';
import { readTemplate } from '../../src/lib/templating/read-template';
import type {
    PrecompiledTemplate,
    RegionSource,
    TemplateReading,
    ValueSource
} from '../../src/lib/templating/types';
import { precompileTemplate } from '../../src/precompile';
import { renderToString } from '../../src/server';
import { createServerWindow } from '../support/server-window';

type Tag = (chunks: TemplateStringsArray, ...values: TemplateTagValue[]) => any;
type Fixture = (tag: Tag, props: Record<string, any>) => any;
type TemplateCall = (
    template: PrecompiledTemplate,
    ...values: TemplateTagValue[]
) => ContextFunction;

// One precompiled constant per call site, as the build hoists it.
const precompiled = new WeakMap<TemplateStringsArray, PrecompiledTemplate>();
const precompiledTag =
    (html: Tag): Tag =>
    (chunks, ...values) => {
        let template = precompiled.get(chunks);

        if (!template) {
            template = precompileTemplate([...chunks]);
            precompiled.set(chunks, template);
        }

        return (html as unknown as TemplateCall)(template, ...values);
    };

const twins = (fixture: Fixture) => ({
    precompiledForm: component<Record<string, any>>((html, props) =>
        fixture(precompiledTag(html as unknown as Tag), props)
    ),
    runtimeForm: component<Record<string, any>>((html, props) =>
        fixture(html as unknown as Tag, props)
    )
});

const Card = component<{ children?: any; kind?: string; title?: string }>(
    (html, { children, kind, title }) => html`
        <section class=${kind}>
            <h3>${title}</h3>
            ${children}
        </section>
    `
);
const Panel = component<{ slots?: Record<string, any> }>(
    (html, { slots = {} }) => html`
        <div class="panel">
            ${slots.header}
            <hr />
            ${slots.footer}
        </div>
    `
);
const Row = component<{ cells: string[] }>(
    (html, { cells }) => html`
        <tr>${cells.map((cell) => Cell({ text: cell }))}</tr>
    `
);
const Cell = component<{ text: string }>(
    (html, { text }) => html`
        <td>${text}</td>
    `
);

// prettier-ignore
const fixtures: Record<string, [Fixture, Record<string, any>]> = {
    'component elements': [
        (html, { extra, label }) => html`
            <main>
                <${Card} title=${label} kind="info" big ...${extra}>
                    Hello ${label}
                    <${Card} title="inner" />
                </>
            </main>
        `,
        { extra: { kind: 'note' }, label: 'one' }
    ],
    'named slots': [
        (html, { label }) => html`
            <${Panel}>
                <h2 slot="header">Title ${label}</h2>
                <b slot="footer">foot</b>
            </>
        `,
        { label: 'two' }
    ],
    tables: [
        (html, { rows }) => html`
            <table>
                <tbody>
                    ${rows.map((cells: string[]) => Row({ cells }))}
                </tbody>
            </table>
        `,
        { rows: [['a', 'b'], ['c', 'd']] }
    ],
    'attribute slots': [
        (html, { href, label }) => html`
            <a href=${href} title="${label}" data-x='${label}' class="link">
                ${label}
            </a>
        `,
        { href: '/docs', label: 'three' }
    ],
    'fragment roots': [
        (html, { label }) => html`<li>a</li><li>${label}</li>`,
        { label: 'four' }
    ],
    'whitespace forms': [
        (html, { label }) => html`
            <article>
                <p>
                    Total:
                    ${label}
                    items
                </p>
                <pre>  kept
    ${label}
</pre>
            </article>
        `,
        { label: 'five' }
    ]
};

// A runtime region's reading, taken as the runtime takes it.
const readRegion = (statics: string[]) => {
    markFragmentRegion(statics);

    return readTemplate(statics);
};

// Both readings match, field by field, through every component region.
const expectSameReading = (
    runtime: TemplateReading,
    fromBuild: TemplateReading
) => {
    expect(fromBuild.statics).to.deep.equal(runtime.statics);
    expect([...fromBuild.attrSlots]).to.deep.equal([...runtime.attrSlots]);
    expect(fromBuild.fragment).to.equal(runtime.fragment);
    expect(
        fromBuild.tableContentTokens && [...fromBuild.tableContentTokens]
    ).to.deep.equal(
        runtime.tableContentTokens && [...runtime.tableContentTokens]
    );
    expect(fromBuild.values?.length).to.equal(runtime.values?.length);
    runtime.values?.forEach((source, index) =>
        expectSameSource(source, fromBuild.values![index]!)
    );
};

const expectSameRegion = (runtime: RegionSource, fromBuild: RegionSource) => {
    expectSameReading(
        readRegion(runtime.template as string[]),
        inflateTemplate(fromBuild.template as PrecompiledTemplate)
    );
    expect(fromBuild.values.length).to.equal(runtime.values.length);
    runtime.values.forEach((source, index) =>
        expectSameSource(source, fromBuild.values[index]!)
    );
};

const expectSameSource = (runtime: ValueSource, fromBuild: ValueSource) => {
    if (typeof runtime === 'number' || !('tag' in runtime)) {
        expect(fromBuild).to.deep.equal(runtime);
        return;
    }

    const component = fromBuild as typeof runtime;

    expect(component.tag).to.equal(runtime.tag);
    expect(component.props).to.deep.equal(runtime.props);
    expect(!!component.children).to.equal(!!runtime.children);
    runtime.children && expectSameRegion(runtime.children, component.children!);
    expect(component.slots?.map(([name]) => name)).to.deep.equal(
        runtime.slots?.map(([name]) => name)
    );
    runtime.slots?.forEach(([, region], index) =>
        expectSameRegion(region, component.slots![index]![1])
    );
};

// The chunks each fixture renders with, captured from a plain tag call.
const chunksOf = (fixture: Fixture, props: Record<string, any>) => {
    let captured: TemplateStringsArray | undefined;

    fixture(
        ((chunks: TemplateStringsArray) => {
            captured = chunks;
            return (() => undefined) as unknown as ContextFunction;
        }) as Tag,
        props
    );

    return captured!;
};

const mount = (app: ContextFunction) => {
    const root = document.createElement('div');

    document.body.append(root);
    init({ app, root });

    return root;
};

describe('precompiled template parity', () => {
    Object.entries(fixtures).forEach(([name, [fixture, props]]) => {
        describe(name, () => {
            const { precompiledForm, runtimeForm } = twins(fixture);

            it('reads the same as the runtime', () => {
                const chunks = chunksOf(fixture, props);

                expectSameReading(
                    readTemplate(chunks),
                    inflateTemplate(precompileTemplate([...chunks]))
                );
            });

            it('renders the same markup in the browser', () => {
                const runtimeRoot = mount(runtimeForm(props));
                const precompiledRoot = mount(precompiledForm(props));

                expect(precompiledRoot.innerHTML).to.equal(
                    runtimeRoot.innerHTML
                );
                runtimeRoot.remove();
                precompiledRoot.remove();
            });

            it('serializes the same markup on the server', async () => {
                const [runtimeMarkup, precompiledMarkup] = await Promise.all([
                    renderToString(runtimeForm(props), {
                        window: createServerWindow()
                    }),
                    renderToString(precompiledForm(props), {
                        window: createServerWindow()
                    })
                ]);

                expect(precompiledMarkup).to.equal(runtimeMarkup);
            });
        });
    });

    describe('el() templates', () => {
        [
            'div',
            'span',
            'a',
            'img',
            'input',
            'br',
            'col',
            'colgroup',
            'table',
            'tbody',
            'thead',
            'tfoot',
            'tr',
            'td',
            'th',
            'caption',
            'svg',
            'footer'
        ].forEach((tag) => {
            it(`reads <${tag}> the same as the runtime`, () => {
                const template = elTemplate(tag);

                expectSameReading(
                    readTemplate([...template.statics]),
                    inflateTemplate(template)
                );
            });
        });
    });

    describe('hydration across forms', () => {
        const Counter: Fixture = (html, { count, increment }) => html`
            <div>
                <button $click=${increment}>Add</button>
                <output>
                    ${count.effect(({ value }: { value: number }) => `${value}`)}
                </output>
            </div>
        `;

        const hydrateAcross = async (from: 'precompiled' | 'runtime') => {
            const { precompiledForm, runtimeForm } = twins(Counter);
            const [serveWith, hydrateWith] =
                from === 'runtime'
                    ? [runtimeForm, precompiledForm]
                    : [precompiledForm, runtimeForm];
            const count = activity(0);
            const increment = () => count.update(count.value() + 1);
            const served = await renderToString(
                serveWith({ count, increment }),
                { window: createServerWindow() }
            );
            const root = document.createElement('div');

            root.innerHTML = served;
            document.body.append(root);

            const observer = new MutationObserver(() => undefined);

            observer.observe(root, {
                characterData: true,
                childList: true,
                subtree: true
            });
            await hydrate({ app: hydrateWith({ count, increment }), root });

            const corrections = observer
                .takeRecords()
                .filter((record) => record.target !== root);

            observer.disconnect();
            expect(root.innerHTML).to.equal(served);
            expect(corrections).to.deep.equal([]);
            root.querySelector('button')!.click();
            expect(root.querySelector('output')!.textContent).to.equal('1');
            root.remove();
        };

        it('hydrates runtime-served markup with precompiled templates', () =>
            hydrateAcross('runtime'));

        it('hydrates precompiled-served markup with runtime templates', () =>
            hydrateAcross('precompiled'));
    });
});
