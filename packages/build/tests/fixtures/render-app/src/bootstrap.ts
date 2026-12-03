import {
    APP_ROOT_ID,
    STATE_SCRIPT_ID,
    hydrate,
    primeResources,
    type SerializedStateEnvelope
} from '@loom-js/core';

import { App } from './app';

const payload = document.getElementById(STATE_SCRIPT_ID)?.textContent?.trim();

payload && primeResources(JSON.parse(payload) as SerializedStateEnvelope);
hydrate({
    app: App(),
    root: document.getElementById(APP_ROOT_ID) ?? undefined
});
