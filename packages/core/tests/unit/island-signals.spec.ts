// Interactivity signals: what makes an instance do something in the browser.
// Read from the settled context tree of a server render; the browser stands
// in for the server runtime through an injected window.
import { expect } from '@esm-bundle/chai';

import {
    activity,
    component,
    createRoutes,
    lazyImport,
    resource,
    routeEffect
} from '../../src';
import { sourceComponent } from '../../src/devtools';
import { renderPage } from '../../src/server';
import type { Component, TemplateTagValue } from '../../src/types';
import { createServerWindow } from '../support/server-window';

// Every component gets a source key so a boundary never lifts for lack of
// one; `key` makes each name unique.
let sourceCount = 0;
const sourced = <Props extends object>(
    made: Component<Props>,
    name: string
) => {
    sourceComponent(made, `src/${name}.ts#${name}-${sourceCount++}`);

    return made;
};

const pageWith = (child: () => TemplateTagValue) =>
    sourced(
        component(
            (html) => html`
                <main>${child()}</main>
            `,
            { name: 'Page' }
        ),
        'Page'
    );

const signalsOfOnlyIsland = async (child: () => TemplateTagValue) => {
    const { interactiveRoot, islands } = await renderPage(pageWith(child)(), {
        islands: true,
        window: createServerWindow()
    });

    expect(interactiveRoot).to.equal(undefined);

    return islands!.map(({ component: name, signals }) => [name, signals]);
};

describe('interactivity signals', () => {
    it('should record an event binding', async () => {
        const SearchTrigger = sourced(
            component(
                (html) => html`
                    <button $click=${() => {}}>Search</button>
                `,
                { name: 'SearchTrigger' }
            ),
            'SearchTrigger'
        );

        expect(await signalsOfOnlyIsland(() => SearchTrigger())).to.deep.equal([
            ['SearchTrigger', ['event:click']]
        ]);
    });

    it('should record $on handlers by event', async () => {
        const Field = sourced(
            component(
                (html) => html`
                    <input $on=${{ input: () => {}, focus: () => {} }} />
                `,
                { name: 'Field' }
            ),
            'Field'
        );

        expect(await signalsOfOnlyIsland(() => Field())).to.deep.equal([
            ['Field', ['event:input', 'event:focus']]
        ]);
    });

    it('should record mount and unmount handlers', async () => {
        const Chart = sourced(
            component(
                (html, { onMounted, onUnmounted }) => {
                    onMounted(() => {});
                    onUnmounted(() => {});

                    return html`
                        <canvas></canvas>
                    `;
                },
                { name: 'Chart' }
            ),
            'Chart'
        );

        expect(await signalsOfOnlyIsland(() => Chart())).to.deep.equal([
            ['Chart', ['mounted', 'unmounted']]
        ]);
    });

    it('should record a module-scope activity subscription', async () => {
        const time = activity('12:00');
        const Clock = sourced(
            component(
                (html) => html`
                    <time>${time.effect(({ value }) => value)}</time>
                `,
                { name: 'Clock' }
            ),
            'Clock'
        );

        expect(await signalsOfOnlyIsland(() => Clock())).to.deep.equal([
            ['Clock', ['activity']]
        ]);
    });

    it('should not count an owned data activity or static content', async () => {
        const TopicBody = sourced(
            component(
                (html, { onCreated, own }) => {
                    const topic = own(() =>
                        activity('', async ({ update }) => {
                            update(
                                await resource(
                                    'islands:page:a',
                                    async () => 'body'
                                )
                            );
                        })
                    );

                    onCreated(() => topic.update(''));

                    return html`
                        <article>${topic.effect(({ value }) => value)}</article>
                    `;
                },
                { name: 'TopicBody' }
            ),
            'TopicBody'
        );

        expect(await signalsOfOnlyIsland(() => TopicBody())).to.deep.equal([]);
    });

    it('should not count route values or lazy imports', async () => {
        const DocsNav = sourced(
            component(
                (html) => html`
                    <nav>
                        ${routeEffect(({ value }) => value.pathname ?? '')}
                    </nav>
                `,
                { name: 'DocsNav' }
            ),
            'DocsNav'
        );
        const icons = lazyImport(Symbol('island-icons'), async () => 'icons');
        const Icons = sourced(
            component(
                (html) => html`
                    <i>${icons.effect(({ value }) => String(value ?? ''))}</i>
                `,
                { name: 'Icons' }
            ),
            'Icons'
        );

        createRoutes({});

        expect(
            await signalsOfOnlyIsland(() => [DocsNav(), Icons()])
        ).to.deep.equal([]);
    });
});
