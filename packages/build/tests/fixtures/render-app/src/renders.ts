// Counts App renders in one module instance, so a response shows whether
// it was rendered again or served from a cache.
let renders = 0;

export const nextRender = () => `render ${++renders}`;
