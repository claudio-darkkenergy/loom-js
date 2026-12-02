// Never called on boot; the build tests check how these chunks ship.
export const lazyModules = {
    docsPage: () => import('./docs/'),
    widget: async () => (await import('./lazy/Widget')).Widget
};
