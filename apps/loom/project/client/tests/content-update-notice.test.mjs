import { describe, it } from 'node:test';

import {
    announceUpdate,
    dismissUpdate,
    leavePage,
    NO_UPDATE
} from '../../../src/app/logic/content-update-notice.ts';
import assert from 'node:assert/strict';

const update = (version, path = '/docs/a') => ({ path, version });

describe('the content update notice', () => {
    it('shows a newer version of the current page', () => {
        assert.deepEqual(announceUpdate(NO_UPDATE, update('v2')), {
            path: '/docs/a',
            version: 'v2'
        });
    });

    it('hides on dismiss, until a newer version', () => {
        const dismissed = dismissUpdate(
            announceUpdate(NO_UPDATE, update('v2'))
        );

        assert.equal(dismissed.version, undefined);
        assert.equal(
            announceUpdate(dismissed, update('v2')).version,
            undefined
        );
        assert.equal(announceUpdate(dismissed, update('v3')).version, 'v3');
    });

    it('hides when the visitor leaves the page it was about', () => {
        const shown = announceUpdate(NO_UPDATE, update('v2'));

        assert.equal(leavePage(shown, '/docs/a'), shown);
        assert.equal(leavePage(shown, '/docs/b').version, undefined);
    });
});
