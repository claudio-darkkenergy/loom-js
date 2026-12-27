// The version watcher: checks the current page's served version while the
// page is visible, and reports a newer one once, without touching the page.
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';

import { watchVersion } from '../../src/freshness';

const INTERVAL = 1000;

const served = (version?: string) =>
    new Response(null, {
        headers: version ? { 'loom-version': version } : {}
    });

describe('watchVersion', () => {
    let clock: sinon.SinonFakeTimers;
    let fetchStub: sinon.SinonStub;
    let meta: HTMLMetaElement | undefined;
    let visibility: DocumentVisibilityState;
    let stop: (() => void) | undefined;
    const startUrl = location.href;

    const setVersion = (version?: string) => {
        meta?.remove();
        meta = undefined;

        if (version) {
            meta = document.createElement('meta');
            meta.name = 'loom-version';
            meta.content = version;
            document.head.append(meta);
        }
    };
    const setVisibility = (state: DocumentVisibilityState) => {
        visibility = state;
        document.dispatchEvent(new Event('visibilitychange'));
    };
    const start = () => {
        const onNewVersion = sinon.spy();

        stop = watchVersion({ interval: INTERVAL, onNewVersion });

        return onNewVersion;
    };

    beforeEach(() => {
        visibility = 'visible';
        Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            get: () => visibility
        });
        clock = sinon.useFakeTimers({
            toFake: ['setInterval', 'clearInterval', 'setTimeout']
        });
        fetchStub = sinon.stub(window, 'fetch');
        setVersion('v1');
    });

    afterEach(() => {
        stop?.();
        stop = undefined;
        sinon.restore();
        clock.restore();
        setVersion();
        delete (document as { visibilityState?: unknown }).visibilityState;
        history.replaceState(null, '', startUrl);
    });

    it('reports a newer served version once', async () => {
        fetchStub.callsFake(async () => served('v2'));

        const onNewVersion = start();

        await clock.tickAsync(INTERVAL);
        await clock.tickAsync(INTERVAL);

        expect(onNewVersion.callCount).to.equal(1);
        expect(onNewVersion.firstCall.args[0]).to.equal('v2');
    });

    it('reports each later version once more', async () => {
        fetchStub.callsFake(async () => served('v2'));

        const onNewVersion = start();

        await clock.tickAsync(INTERVAL);
        fetchStub.callsFake(async () => served('v3'));
        await clock.tickAsync(INTERVAL);

        expect(onNewVersion.args.map(([version]) => version)).to.deep.equal([
            'v2',
            'v3'
        ]);
    });

    it('stays quiet while the served version is the one on screen', async () => {
        fetchStub.callsFake(async () => served('v1'));

        const onNewVersion = start();

        await clock.tickAsync(INTERVAL * 3);

        expect(fetchStub.callCount).to.equal(3);
        expect(onNewVersion.called).to.equal(false);
    });

    it('asks for headers only, without credentials or the browser cache', async () => {
        fetchStub.callsFake(async () => served('v1'));
        start();
        await clock.tickAsync(INTERVAL);

        const [url, init] = fetchStub.firstCall.args as [string, RequestInit];

        expect(url).to.equal(location.href);
        expect(init).to.deep.include({
            cache: 'no-store',
            credentials: 'omit',
            method: 'HEAD'
        });
    });

    it('makes no requests while hidden, and checks at once when shown', async () => {
        fetchStub.callsFake(async () => served('v2'));

        const onNewVersion = start();

        setVisibility('hidden');
        await clock.tickAsync(INTERVAL * 3);

        expect(fetchStub.called).to.equal(false);

        setVisibility('visible');
        await clock.tickAsync(0);

        expect(fetchStub.callCount).to.equal(1);
        expect(onNewVersion.calledOnceWith('v2')).to.equal(true);
    });

    it('takes the first version after a navigation as the new baseline', async () => {
        fetchStub.callsFake(async () => served('v1'));

        const onNewVersion = start();

        await clock.tickAsync(INTERVAL);
        history.pushState(null, '', '/other-topic');
        fetchStub.callsFake(async () => served('w1'));
        await clock.tickAsync(INTERVAL);

        expect(onNewVersion.called).to.equal(false);

        fetchStub.callsFake(async () => served('w2'));
        await clock.tickAsync(INTERVAL);

        expect(onNewVersion.calledOnceWith('w2')).to.equal(true);
    });

    it('stops checking a URL whose response has no version', async () => {
        fetchStub.callsFake(async () => served('v1'));
        start();
        history.pushState(null, '', '/static-page');
        fetchStub.callsFake(async () => served());
        await clock.tickAsync(INTERVAL * 3);

        expect(fetchStub.callCount).to.equal(1);

        history.pushState(null, '', '/another-topic');
        fetchStub.callsFake(async () => served('x1'));
        await clock.tickAsync(INTERVAL);

        expect(fetchStub.callCount).to.equal(2);
    });

    it('waits for a versioned URL when the page has no version', async () => {
        setVersion();
        fetchStub.callsFake(async () => served('v1'));
        start();
        await clock.tickAsync(INTERVAL * 2);

        expect(fetchStub.called).to.equal(false);
    });

    it('ends every check when stopped', async () => {
        let answer: (response: Response) => void = () => {};

        fetchStub.callsFake(
            () =>
                new Promise<Response>((resolve) => {
                    answer = resolve;
                })
        );

        const onNewVersion = start();

        await clock.tickAsync(INTERVAL);
        stop!();
        answer(served('v2'));
        await clock.tickAsync(INTERVAL * 3);
        setVisibility('hidden');
        setVisibility('visible');
        await clock.tickAsync(0);

        expect(fetchStub.callCount).to.equal(1);
        expect(onNewVersion.called).to.equal(false);
    });

    it('ignores a failed check', async () => {
        fetchStub.rejects(new TypeError('offline'));

        const onNewVersion = start();

        await clock.tickAsync(INTERVAL);
        fetchStub.callsFake(async () => served('v2'));
        await clock.tickAsync(INTERVAL);

        expect(onNewVersion.calledOnceWith('v2')).to.equal(true);
    });
});
