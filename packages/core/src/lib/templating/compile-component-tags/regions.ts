import type { ValueSource } from '../types';
import type { Frame, Region } from './types';

// Region assembly: every scanner writes template output through these
// primitives, so the statics/values bookkeeping lives in exactly one place.

export const createRegion = (): Region => ({ statics: [''], values: [] });

export const pushText = (region: Region, text: string) => {
    region.statics[region.statics.length - 1] += text;
};

export const pushSlot = (region: Region, source: ValueSource) => {
    region.values.push(source);
    region.statics.push('');
};

export const mergeRegion = (target: Region, source: Region) => {
    pushText(target, source.statics[0] as string);
    source.values.forEach((value, valueIndex) => {
        pushSlot(target, value);
        pushText(target, source.statics[valueIndex + 1] as string);
    });
};

export const slotRegionFor = (frame: Frame, label: string): Region => {
    const regions = (frame.slotRegions ||= new Map());
    let slotRegion = regions.get(label);

    if (!slotRegion) {
        regions.set(label, (slotRegion = createRegion()));
    }

    return slotRegion;
};
