// The island page upgrade: the first in-app navigation imports the app
// entry, whose `hydrate` swaps the app in. Ineligible navigations, and any
// navigation while the upgrade is pending, stay document loads.
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';

import { route } from '../../src';
import { hydrateIslands } from '../../src/islands';
import { setLocationOverride, type DomWindow } from '../../src/lib/dom';

const APP_ENTRY = new URL('../support/upgrade-app-entry.ts', import.meta.url)
    .href;
const INERT_ENTRY = new URL(
    '../support/upgrade-inert-entry.ts',
    import.meta.url
).href;
const startHref = window.location.href;
let entryRun = 0;

// A fresh module URL per spec, so the entry evaluates (and hydrates) again.
const freshEntry = (entry = APP_ENTRY) => `${entry}?run=${entryRun++}`;

const waitFor = async (predicate: () => boolean, timeout = 2000) => {
    const deadline = Date.now() + timeout;

    while (!predicate()) {
        if (Date.now() > deadline) {
            throw new Error('timed out');
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
    }
};

// An island page root with static links and room to scroll.
const islandPage = (links: string) => {
    const root = document.createElement('div');
    const spacer = document.createElement('div');

    root.dataset.upgradeRoot = '';
    root.innerHTML = `<p class="island-page">island</p>${links}`;
    spacer.style.height = '5000px';
    document.body.append(root, spacer);

    return {
        cleanup: () => {
            root.remove();
            spacer.remove();
        },
        root
    };
};

// Dispatches a click and reports whether a handler took it, never letting
// the test page itself navigate.
const click = (target: Element, init: MouseEventInit = {}) => {
    let taken = false;
    const guard = (event: Event) => {
        taken = event.defaultPrevented;
        event.preventDefault();
    };

    window.addEventListener('click', guard, { once: true });
    target.dispatchEvent(
        new MouseEvent('click', {
            bubbles: true,
            button: 0,
            cancelable: true,
            ...init
        })
    );

    return taken;
};

// Swaps in a live location whose `assign` and `replace` are spies.
const stubLocation = () => {
    const assign = sinon.spy();
    const replace = sinon.spy();
    const live = { assign, replace } as unknown as Location;

    (['hash', 'href', 'origin', 'pathname', 'search'] as const).forEach((key) =>
        Object.defineProperty(live, key, {
            enumerable: true,
            get: () => window.location[key]
        })
    );
    setLocationOverride(window as DomWindow, live);

    return { assign, replace };
};

describe('island upgrade', () => {
    // Every spec stubs navigation, so a fallback never unloads the runner.
    let navigation: ReturnType<typeof stubLocation>;

    beforeEach(() => {
        navigation = stubLocation();
    });

    // A fallback still pending when its spec ends must not unload the runner.
    after(() => setLocationOverride(window as DomWindow, window.location));

    afterEach(() => {
        window.history.replaceState(null, '', startHref);
        window.scrollTo(0, 0);
        document
            .querySelectorAll('link[rel="modulepreload"]')
            .forEach((link) => link.remove());
        sinon.restore();
    });

    it('should upgrade a plain link to the app without a document load', async () => {
        const { cleanup, root } = islandPage(
            '<a class="go" href="/upgrade-a">go</a>'
        );

        await hydrateIslands({
            registry: {},
            root,
            upgrade: { entry: freshEntry() }
        });

        expect(click(root.querySelector('.go')!)).to.equal(true);
        expect(window.location.pathname).to.equal('/upgrade-a');
        await waitFor(() => !!root.querySelector('.upgraded'));
        expect(root.querySelector('.path')?.textContent).to.equal('/upgrade-a');
        expect(root.querySelector('.island-page')).to.equal(null);
        expect(navigation.replace.called).to.equal(false);
        cleanup();
    });

    it('should upgrade a route() call from an island and then route as an SPA', async () => {
        const { cleanup, root } = islandPage('');
        const { assign } = navigation;

        await hydrateIslands({
            registry: {},
            root,
            upgrade: { entry: freshEntry() }
        });
        route(null, { href: '/upgrade-b' });
        await waitFor(() => !!root.querySelector('.upgraded'));
        // Upgraded, the window's router navigates client-side.
        route(null, { href: '/upgrade-c' });

        expect(window.location.pathname).to.equal('/upgrade-c');
        expect(assign.callCount).to.equal(0);
        cleanup();
    });

    it('should load a document when the app entry fails to import', async () => {
        const { cleanup, root } = islandPage('');
        const { replace } = navigation;

        await hydrateIslands({
            registry: {},
            root,
            upgrade: { entry: '/missing-entry.js' }
        });
        route(null, { href: '/upgrade-d' });
        await waitFor(() => replace.called);

        expect(replace.calledOnceWith(`${window.location.origin}/upgrade-d`)).to
            .be.true;
        cleanup();
    });

    it('should load a document when the app does not mount within maxWait', async () => {
        const { cleanup, root } = islandPage('');
        const { replace } = navigation;

        await hydrateIslands({
            registry: {},
            root,
            upgrade: { entry: freshEntry(INERT_ENTRY), maxWait: 50 }
        });
        route(null, { href: '/upgrade-e' });
        await waitFor(() => replace.called);

        expect(replace.calledOnceWith(`${window.location.origin}/upgrade-e`)).to
            .be.true;
        cleanup();
    });

    it("should scroll to the target's fragment after the swap", async () => {
        const { cleanup, root } = islandPage(
            '<a class="go" href="/upgrade-f#deep">go</a>'
        );
        const scrolled = sinon.spy(Element.prototype, 'scrollIntoView');

        await hydrateIslands({
            registry: {},
            root,
            upgrade: { entry: freshEntry() }
        });
        click(root.querySelector('.go')!);
        await waitFor(() => scrolled.called);

        expect(scrolled.firstCall.thisValue).to.equal(
            root.querySelector('#deep')
        );
        cleanup();
    });

    it("should restore the island page's offset on back", async () => {
        const { cleanup, root } = islandPage(
            '<a class="go" href="/upgrade-g">go</a>'
        );

        await hydrateIslands({
            registry: {},
            root,
            upgrade: { entry: freshEntry() }
        });
        window.scrollTo(0, 1200);
        click(root.querySelector('.go')!);
        await waitFor(() => !!root.querySelector('.upgraded'));
        await waitFor(() => window.scrollY === 0);

        window.history.back();
        await waitFor(() => window.scrollY === 1200);
        expect(root.querySelector('.path')?.textContent).to.equal(
            new URL(startHref).pathname
        );
        cleanup();
    });

    it('should load a document for a navigation while the upgrade is pending', async () => {
        const { cleanup, root } = islandPage(
            '<a class="go" href="/upgrade-h">go</a><a class="again" href="/upgrade-i">again</a>'
        );
        const { assign } = navigation;

        await hydrateIslands({
            registry: {},
            root,
            upgrade: { entry: freshEntry() }
        });

        expect(click(root.querySelector('.go')!)).to.equal(true);
        expect(click(root.querySelector('.again')!)).to.equal(false);
        route(null, { href: '/upgrade-j' });
        expect(assign.calledOnceWith('/upgrade-j')).to.be.true;
        await waitFor(() => !!root.querySelector('.upgraded'));
        cleanup();
    });

    it('should leave ineligible clicks to the browser', async () => {
        const { cleanup, root } = islandPage(
            [
                '<a class="doc" href="/account/settings">doc</a>',
                '<a class="other" href="https://example.com/x">other</a>',
                '<a class="blank" href="/upgrade-k" target="_blank">blank</a>',
                '<a class="download" href="/upgrade-k" download>download</a>',
                '<a class="hash" href="#top">hash</a>',
                '<a class="plain" href="/upgrade-k">plain</a>'
            ].join('')
        );

        await hydrateIslands({
            registry: {},
            root,
            upgrade: {
                documentRoutes: ['/account/*'],
                entry: freshEntry()
            }
        });

        const prevented = (anchor: Element) => {
            anchor.addEventListener(
                'click',
                (event) => event.preventDefault(),
                {
                    once: true
                }
            );

            return anchor;
        };

        expect(click(root.querySelector('.doc')!)).to.equal(false);
        expect(click(root.querySelector('.other')!)).to.equal(false);
        expect(click(root.querySelector('.blank')!)).to.equal(false);
        expect(click(root.querySelector('.download')!)).to.equal(false);
        expect(click(root.querySelector('.hash')!)).to.equal(false);
        expect(
            click(root.querySelector('.plain')!, { metaKey: true })
        ).to.equal(false);
        expect(
            click(root.querySelector('.plain')!, { ctrlKey: true })
        ).to.equal(false);
        expect(click(root.querySelector('.plain')!, { button: 1 })).to.equal(
            false
        );
        // Taken by an island's own handler: still prevented, never upgraded.
        click(prevented(root.querySelector('.plain')!));
        expect(window.location.href).to.equal(startHref);
        expect(root.querySelector('.island-page')).to.not.equal(null);
        cleanup();
    });

    it('should preload the app entry once on intent and never at boot', async () => {
        const { cleanup, root } = islandPage(
            '<a class="doc" href="/account">doc</a><a class="plain" href="/upgrade-l">plain</a>'
        );
        const entry = freshEntry();
        const preloads = () =>
            document.querySelectorAll(
                `link[rel="modulepreload"][href="${entry}"]`
            ).length;

        await hydrateIslands({
            registry: {},
            root,
            upgrade: { documentRoutes: ['/account'], entry }
        });
        expect(preloads()).to.equal(0);
        expect(
            performance
                .getEntriesByType('resource')
                .some((resource) => resource.name === entry)
        ).to.equal(false);

        root.querySelector('.doc')!.dispatchEvent(
            new PointerEvent('pointerover', { bubbles: true })
        );
        expect(preloads()).to.equal(0);

        root.querySelector('.plain')!.dispatchEvent(
            new PointerEvent('pointerover', { bubbles: true })
        );
        root.querySelector('.plain')!.dispatchEvent(
            new FocusEvent('focusin', { bubbles: true })
        );
        expect(preloads()).to.equal(1);
        cleanup();
    });

    it("should load the target route's stylesheets before the swap", async () => {
        const { cleanup, root } = islandPage(
            '<a class="go" href="/upgrade-m">go</a>'
        );
        const outlineAtSwap: string[] = [];
        // Read in the swap's own mutation callback, before anything else runs.
        const observer = new MutationObserver(() => {
            const swapped = root.querySelector('.upgraded');

            swapped &&
                outlineAtSwap.push(getComputedStyle(swapped).outlineColor);
        });

        observer.observe(root, { childList: true, subtree: true });
        await hydrateIslands({
            registry: {},
            root,
            upgrade: { entry: freshEntry() }
        });
        click(root.querySelector('.go')!);
        await waitFor(() => outlineAtSwap.length > 0);
        observer.disconnect();

        expect(outlineAtSwap[0]).to.equal('rgb(1, 2, 3)');
        cleanup();
    });
});
