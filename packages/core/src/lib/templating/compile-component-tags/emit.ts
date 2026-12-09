import type { ComponentSource, RegionSource } from '../types';
import type { Frame, Region } from './types';

// Source emission: turns a fully-scanned frame into its component source —
// plain data the runtime turns into a getter (`value-getters.ts`).

const toRegionSource = ({ statics, values }: Region): RegionSource => ({
    template: statics,
    values
});

export const toComponentSource = (frame: Frame): ComponentSource => {
    const { props, region, slotRegions, tagIndex } = frame;
    const source: ComponentSource = { props, tag: tagIndex };

    if (
        region &&
        (region.values.length || region.statics.some((text) => text.trim()))
    ) {
        source.children = toRegionSource(region);
    }

    // One region per named slot (design Decision 1 of `add-named-slots`) —
    // a slot region is never empty by construction.
    if (slotRegions) {
        source.slots = Array.from(slotRegions, ([name, slotRegion]) => [
            name,
            toRegionSource(slotRegion)
        ]);
    }

    return source;
};
