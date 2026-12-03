// Compile-time assertions for `component`'s options — covered by
// `type-check-tests`; never executed.
import { component } from '../../src';
import type { TemplateFunction } from '../../src/types';

declare const template: TemplateFunction<{}>;

export const assertHoleOption = () => {
    component(template, { hole: true });
    component(template, { hole: false, name: 'Avatar' });
    component(template, {});

    // @ts-expect-error — `hole` is a boolean.
    component(template, { hole: 'yes' });
};
