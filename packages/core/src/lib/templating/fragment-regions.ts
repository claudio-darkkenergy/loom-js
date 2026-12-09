// Synthesized children/slot regions always render fragment-rooted, whatever
// their node count. A runtime region's flag is keyed by its statics — the
// chunks identity the parser receives; a precompiled region carries it.
const fragmentRegions = new WeakSet<ArrayLike<string>>();

export const markFragmentRegion = (statics: ArrayLike<string>) => {
    fragmentRegions.add(statics);
};

export const isFragmentRegion = (chunks: ArrayLike<string>) =>
    fragmentRegions.has(chunks);
