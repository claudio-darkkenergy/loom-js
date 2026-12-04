// Island boundaries: outermost interactive instance, lifting until props
// serialize, the `island` option, and the marked output `renderPage` writes.
import { expect } from '@esm-bundle/chai';

import { activity, component, visit } from '../../src';
import { sourceComponent } from '../../src/devtools';
import { renderPage, renderToString } from '../../src/server';
import type {
    Component,
    ContextFunction,
    TemplateTagValue
} from '../../src/types';
import { createServerWindow } from '../support/server-window';

let sourceCount = 0;
const sourced = <Props extends object>(
    made: Component<Props>,
    name: string
) => {
    sourceComponent(made, `src/${name}.ts#${name}${sourceCount++}`);

    return made;
};

const clicker = (name: string, options: { island?: boolean } = {}) =>
    sourced(
        component(
            (html, { children }) => html`
                <button $click=${() => {}}>${name}${children}</button>
            `,
            { name, ...options }
        ),
        name
    );

const page = (child: () => TemplateTagValue) =>
    sourced(
        component(
            (html) => html`
                <main>${child()}</main>
            `,
            { name: 'Page' }
        ),
        'Page'
    );

const render = (app: ContextFunction, options: { holes?: boolean } = {}) =>
    renderPage(app, {
        ...options,
        islands: true,
        window: createServerWindow()
    });

const idsOf = ({ islands }: { islands?: { id: string }[] }) =>
    islands!.map(({ id }) => id);

describe('island boundaries', () => {
    it('should make the outermost interactive instance the island', async () => {
        const ThemeToggle = clicker('ThemeToggle');
        const Header = sourced(
            component(
                (html) => html`
                    <header $click=${() => {}}>${ThemeToggle()}</header>
                `,
                { name: 'Header' }
            ),
            'Header'
        );

        expect(idsOf(await render(page(() => Header())()))).to.deep.equal([
            'Header-0'
        ]);
    });

    it('should leave an interactive root with no islands', async () => {
        const shared = activity(0);
        const App = sourced(
            component(
                (html) => html`
                    <main>${shared.effect(({ value }) => String(value))}</main>
                `,
                { name: 'App' }
            ),
            'App'
        );
        const { interactiveRoot, islands } = await render(App());

        expect(islands).to.deep.equal([]);
        expect(interactiveRoot).to.deep.equal({
            component: 'App',
            signals: ['activity']
        });
    });
});

describe('lifting', () => {
    it('should merge siblings that share an activity into their parent', async () => {
        const FilterBar = sourced(
            component<{ query: ReturnType<typeof activity<string>> }>(
                (html, { query }) => html`
                    <input value=${query.bind()} />
                `,
                { name: 'FilterBar' }
            ),
            'FilterBar'
        );
        const ResultsList = sourced(
            component<{ query: ReturnType<typeof activity<string>> }>(
                (html, { query }) => html`
                    <ul>
                        ${query.effect(({ value }) => value)}
                    </ul>
                `,
                { name: 'ResultsList' }
            ),
            'ResultsList'
        );
        const Layout = sourced(
            component(
                (html, { own }) => {
                    const query = own(() => activity(''));

                    return html`
                        <section>
                            ${FilterBar({ query })}${ResultsList({ query })}
                        </section>
                    `;
                },
                { name: 'Layout' }
            ),
            'Layout'
        );
        const result = await render(page(() => Layout())());

        expect(idsOf(result)).to.deep.equal(['Layout-0']);
        expect(
            result.lifts!.map(({ component: name, into }) => [name, into])
        ).to.deep.equal([
            ['FilterBar', 'Layout'],
            ['ResultsList', 'Layout']
        ]);
    });

    it('should lift a callback prop to the parent', async () => {
        const Picker = sourced(
            component<{ onSelect: () => void }>(
                (html, { onSelect }) => html`
                    <button $click=${onSelect}>pick</button>
                `,
                { name: 'Picker' }
            ),
            'Picker'
        );
        const Chooser = sourced(
            component(
                (html) => html`
                    <div>${Picker({ onSelect: () => {} })}</div>
                `,
                { name: 'Chooser' }
            ),
            'Chooser'
        );
        const result = await render(page(() => Chooser())());

        expect(idsOf(result)).to.deep.equal(['Chooser-0']);
        expect(result.lifts![0]!.reason).to.match(/onSelect/);
    });

    it('should lift a component without a source key', async () => {
        const Inline = component(
            (html) => html`
                <button $click=${() => {}}>inline</button>
            `,
            { name: 'Inline' }
        );
        const Wrapper = sourced(
            component(
                (html) => html`
                    <div>${Inline()}</div>
                `,
                { name: 'Wrapper' }
            ),
            'Wrapper'
        );
        const result = await render(page(() => Wrapper())());

        expect(idsOf(result)).to.deep.equal(['Wrapper-0']);
        expect(result.lifts![0]!.reason).to.match(/source key/);
    });

    it('should keep markup children with the island', async () => {
        const Paragraph = sourced(
            component<{ text: string }>(
                (html, { text }) => html`
                    <p>${text}</p>
                `,
                { name: 'Paragraph' }
            ),
            'Paragraph'
        );
        const Disclosure = clicker('Disclosure');
        const result = await render(
            page(() =>
                Disclosure({
                    children: [
                        Paragraph({ text: 'one' }),
                        Paragraph({ text: 'two' })
                    ]
                })
            )()
        );

        expect(idsOf(result)).to.deep.equal(['Disclosure-0']);
        expect(result.islands![0]!.props).to.deep.equal({
            children: [{ $loomChild: 0 }, { $loomChild: 1 }]
        });
        expect(result.html).to.contain(
            '<!--loom-children:Disclosure-0:0--><p>one</p><!--/loom-children:Disclosure-0:0-->'
        );
    });

    it('should lift interactive children', async () => {
        const Inner = clicker('Inner');
        const Disclosure = clicker('Disclosure');
        const Section = sourced(
            component(
                (html) => html`
                    <section>${Disclosure({ children: Inner() })}</section>
                `,
                { name: 'Section' }
            ),
            'Section'
        );

        expect(idsOf(await render(page(() => Section())()))).to.deep.equal([
            'Section-0'
        ]);
    });
});

describe('the island option', () => {
    it('should force an island without signals', async () => {
        const Chart = sourced(
            component(
                (html, { onRendered }) => {
                    onRendered(() => {});

                    return html`
                        <canvas></canvas>
                    `;
                },
                { island: true, name: 'Chart' }
            ),
            'Chart'
        );

        expect(idsOf(await render(page(() => Chart())()))).to.deep.equal([
            'Chart-0'
        ]);
    });

    it('should hand an opted-out instance’s signals to its parent', async () => {
        const Tooltip = clicker('Tooltip', { island: false });
        const Glossary = sourced(
            component(
                (html) => html`
                    <dl>${Tooltip()}</dl>
                `,
                { name: 'Glossary' }
            ),
            'Glossary'
        );

        expect(idsOf(await render(page(() => Glossary())()))).to.deep.equal([
            'Glossary-0'
        ]);
    });
});

describe('renderPage islands output', () => {
    it('should carry the id, source key and props in the boundary comment', async () => {
        const ThemeToggle = sourced(
            component<{ initial: string }>(
                (html, { initial }) => html`
                    <button $click=${() => {}}>${initial}</button>
                `,
                { name: 'ThemeToggle' }
            ),
            'ThemeToggle'
        );
        const { html, islands } = await render(
            page(() => ThemeToggle({ initial: 'dark' }))()
        );
        const source = islands![0]!.source;

        expect(html).to.contain(
            `<!--loom-island:ThemeToggle-0 ${source} {"initial":"dark"}--><button>dark</button><!--/loom-island:ThemeToggle-0-->`
        );
        expect(islands![0]).to.deep.include({
            component: 'ThemeToggle',
            props: { initial: 'dark' },
            signals: ['event:click']
        });
    });

    it('should escape props so the comment cannot close early', async () => {
        const Note = sourced(
            component<{ text: string }>(
                (html, { text }) => html`
                    <button $click=${() => {}} data-length=${text.length}>
                        note
                    </button>
                `,
                { name: 'Note' }
            ),
            'Note'
        );
        const { html, islands } = await render(
            page(() => Note({ text: '--> <b>' }))()
        );

        expect(html).not.to.contain('--> <b>');
        expect(islands![0]!.props).to.deep.equal({ text: '--> <b>' });
    });

    it('should match renderToString byte for byte without the option', async () => {
        const App = page(() => clicker('Toggle')());
        const plain = await renderToString(App(), {
            window: createServerWindow()
        });
        const unmarked = await renderPage(App(), {
            window: createServerWindow()
        });

        expect(unmarked.html).to.equal(plain);
        expect(unmarked.islands).to.equal(undefined);
    });

    it('should nest an island inside its hole', async () => {
        const AccountMenu = sourced(
            component(
                (html) => html`
                    <button $click=${() => {}}>
                        ${visit().cookie('session') ?? 'guest'}
                    </button>
                `,
                { name: 'AccountMenu' }
            ),
            'AccountMenu'
        );
        const { html } = await render(page(() => AccountMenu())(), {
            holes: true
        });

        expect(html).to.match(
            /<!--loom-hole:AccountMenu-0--><!--loom-island:AccountMenu-0 [^>]*--><button>guest<\/button><!--\/loom-island:AccountMenu-0--><!--\/loom-hole:AccountMenu-0-->/
        );
    });
});
