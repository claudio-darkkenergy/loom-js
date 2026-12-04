// Boot side effects the islands entry runs before hydrating.
(globalThis as { __ISLANDS_SETUP__?: boolean }).__ISLANDS_SETUP__ = true;
