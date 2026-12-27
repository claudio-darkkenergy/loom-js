// One request list for `loom serve` and the adapter's output, so both answer
// the same requests.
export const CHANGE_SECRET = 'parity-secret';

const change = (source, token, keys = ['page:a']) => ({
    body: JSON.stringify({ keys }),
    headers: { authorization: `Bearer ${token}` },
    method: 'POST',
    path: `/_loom/changes/${source}`
});

export const requests = [
    { path: '/' },
    { path: '/account' },
    { path: '/list' },
    { path: '/docs/a' },
    { path: '/docs/a/' },
    { path: '/docs/a?tab=billing' },
    { path: '/docs/new' },
    { path: '/docs/n%C3%A9w' },
    { path: '/docs/editor' },
    { path: '/editor' },
    { path: '/unknown' },
    { path: '/unknown/deep?x=1' },
    { path: '/server/handler.js' },
    { path: '/server/manifest.json' },
    { path: '/feed.txt' },
    { headers: { 'accept-language': 'fr' }, path: '/locale' },
    { headers: { 'accept-language': 'de' }, path: '/locale?tab=billing' },
    {
        headers: { cookie: 'session=ann' },
        path: '/_loom/fragment/private/AccountMenu-0/docs/a'
    },
    {
        headers: { cookie: 'session=bob' },
        path: '/_loom/fragment/private/AccountMenu-0/docs/a'
    },
    { path: '/_loom/fragment/shared/LatestPosts-0/docs/a' },
    { path: '/_loom/fragment/shared/Nope-0/docs/a' },
    { path: '/_loom/changes/cms' },
    change('cms', 'wrong'),
    change('stripe', CHANGE_SECRET),
    change('cms', CHANGE_SECRET)
];

/** `GET /docs/a (cookie: session=ann)`, for assertion messages. */
export const describeRequest = ({ headers = {}, method = 'GET', path }) =>
    [
        method,
        path,
        ...Object.entries(headers)
            .filter(([name]) => name !== 'authorization')
            .map(([name, value]) => `(${name}: ${value})`)
    ].join(' ');

/** What must match between hosts. Render counters differ per process. */
export const summarize = async (response) => ({
    body: (await response.text()).replace(/render \d+/g, 'render N'),
    status: response.status,
    type: response.headers.get('content-type')?.split(';')[0]
});
