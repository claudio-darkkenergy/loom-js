import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';

import { ReservedProps, component } from '../../src';
import { activity } from '../../src/activity';
import {
    ContainerProps,
    TestComponentProps
} from '../support/components/container';
import { Input } from '../support/components/input';
import { runSetup } from '../support/run-setup';

describe('activity', () => {
    let $test: HTMLElement;
    let $unit: HTMLInputElement | null;
    const componentClassName = 'activity-test';
    const testText = 'Testing `activity`...';
    const testRunSetup = ({ effect }: Pick<ContainerProps, 'effect'>) =>
        runSetup({
            containerProps: {
                componentProps: {
                    className: componentClassName,
                    value: testText
                },
                effect,
                TestComponent: Input
            }
        });

    describe('effect()', () => {
        const { effect } = activity<TestComponentProps>({});

        it('should render a component', async () => {
            $test = await testRunSetup({ effect });
            $unit = $test.querySelector('input');

            expect($unit?.localName).to.equal('input');
            expect($unit?.textContent).to.equal('');
        });

        it('should render a `TemplateTagValue` when nesting effects', async () => {
            let $nestedUnit: HTMLSpanElement | null;
            let $childUnit: HTMLParagraphElement | null;
            const { effect: parentEffect, value: outerValue } = activity(3);
            const {
                effect: nestedEffect,
                update: nestedUpdate,
                value: nestedValue
            } = activity(3);
            const { effect: childEffect, value: childValue } = activity(5);
            const TestComponent = component(
                (html) => html`
                    <div>
                        ${parentEffect(({ value: outerMultiplier }) =>
                            nestedEffect(({ value: nestedMultiplier }) =>
                                ChildComponent({
                                    value: outerMultiplier * nestedMultiplier
                                })
                            )
                        )}
                    </div>
                `
            );
            const ChildComponent = component<TestComponentProps>(
                (html, { value }) => html`
                    <div>
                        <span>${value}</span>
                        <p>${childEffect(({ value: num }) => num)}</p>
                    </div>
                `
            );

            $test = await runSetup({ containerProps: { TestComponent } });
            $nestedUnit = $test.querySelector('span');
            $childUnit = $test.querySelector('p');

            expect($nestedUnit?.textContent?.trim()).to.equal(
                String(outerValue() * nestedValue())
            );

            expect($childUnit?.textContent?.trim()).to.equal(
                String(childValue())
            );
            nestedUpdate(7);
            expect($childUnit?.textContent?.trim()).to.equal(
                String(childValue())
            );
        });
    });

    it('reset()', () => {
        const initValue = (Math.random() * 100) / 10;
        const updateValue = (Math.random() * 100) / 10;
        const { reset, update, value } = activity(initValue);

        expect(value()).to.equal(initValue);

        update(updateValue);
        expect(value()).to.equal(updateValue);

        reset();
        expect(value()).to.equal(initValue);
    });

    describe('update()', () => {
        const newClassName = 'update-test';

        describe('w/o transform', () => {
            it('should append to the classname', async () => {
                let updatedClassName: string;
                const { effect, update, value } = activity<
                    TestComponentProps & ReservedProps
                >({ className: componentClassName });

                $test = await testRunSetup({ effect });
                $unit = $test.querySelector('input');
                updatedClassName = `${value().className} ${newClassName}`;

                expect($unit?.className).to.equal(componentClassName);

                update({ className: updatedClassName });
                expect($unit?.className).to.equal(updatedClassName);
            });

            // @TODO Fix & finalize `shouldUpdate` logic (setup examples in experimental project)
            it('should update current change when `force` is `true`', async () => {
                const initValue = new Set([0]);
                const { value } = activity(initValue, { deep: false });

                const newValue = value().add(1);

                // update(newValue);
                expect(value()).to.equal(newValue);

                // update(value(), true);
                // expect($unit?.className).to.equal(componentClassName);
            });
        });

        describe('w/ transform', () => {
            const { effect, update, value } = activity<
                TestComponentProps & ReservedProps
            >({ className: componentClassName }, ({ input, update, value }) =>
                update({
                    className: `${value?.className} ${input.className}`
                })
            );

            beforeEach(async () => {
                $test = await testRunSetup({ effect });
                $unit = $test.querySelector('input');
            });

            it('should append to the classname', () => {
                const updatedClassName = `${value().className} ${newClassName}`;

                expect($unit?.className).to.equal(componentClassName);

                update({ className: newClassName });
                expect($unit?.className).to.equal(updatedClassName);
            });
        });
    });

    describe('value()', () => {
        const defaultTestText = 'Testing `activity.value()`...';
        const updatedTestText = '`activity.value()` updated!';
        let valueActivity: ReturnType<typeof activity<TestComponentProps>>;

        beforeEach(async () => {
            valueActivity = activity<TestComponentProps>({
                value: defaultTestText
            });
            const { effect } = valueActivity;

            $test = await testRunSetup({ effect });
            $unit = $test.querySelector('input');
        });

        it('should equal the default value', () => {
            const { value } = valueActivity;
            expect(value().value).to.equal(defaultTestText);
        });

        it('should equal the updated value', () => {
            const { update, value } = valueActivity;

            update({ value: updatedTestText });
            expect(value().value).to.equal(updatedTestText);
        });

        it('should not update the `initialValue`', () => {
            const { initialValue, update, value } = valueActivity;

            expect(value().value, '1').to.equal(initialValue.value);

            update({ value: updatedTestText });
            expect(defaultTestText, '2').to.equal(initialValue.value);
            expect(value().value, '3').to.not.equal(initialValue.value);
        });
    });

    describe('value isolation', () => {
        it('commits a module namespace without throwing', async () => {
            const namespace = await import('../support/namespace-fixture');
            const namespaceActivity = activity<unknown>(undefined);
            const seenValues: unknown[] = [];

            namespaceActivity.watch(({ value }) => seenValues.push(value));

            expect(() => namespaceActivity.update(namespace)).to.not.throw();
            expect(seenValues).to.have.length(2);

            const stored = namespaceActivity.value() as typeof namespace;

            expect(stored.greeting).to.equal('hello');
            expect(stored.answer).to.equal(42);
        });

        it('copies a null-prototype dictionary into a null-prototype object', () => {
            const dictionary = Object.assign(Object.create(null), {
                alpha: 1,
                beta: 2
            }) as Record<string, number>;
            const dictionaryActivity = activity<Record<string, number>>({});

            dictionaryActivity.update(dictionary);

            const stored = dictionaryActivity.value();

            expect(stored).to.not.equal(dictionary);
            expect(Object.getPrototypeOf(stored)).to.equal(null);
            expect({ ...stored }).to.deep.equal({ alpha: 1, beta: 2 });
        });

        it('copies a plain object with an own `constructor` property', () => {
            const withConstructor = { constructor: 'custom', count: 1 };
            const plainActivity = activity<typeof withConstructor>({
                constructor: 'initial',
                count: 0
            });

            plainActivity.update(withConstructor);
            withConstructor.count = 99;

            expect(plainActivity.value().count).to.equal(1);
            expect(plainActivity.value()).to.not.equal(withConstructor);
        });

        it('keeps a class instance by reference', () => {
            class Point {
                constructor(public x: number) {}
            }
            const point = new Point(1);
            const pointActivity = activity<Point | null>(null);

            pointActivity.update(point);

            expect(pointActivity.value()).to.equal(point);
        });

        it('copies a plain object from another realm', () => {
            const iframe = document.createElement('iframe');

            document.body.appendChild(iframe);

            try {
                const RealmObject = (
                    iframe.contentWindow as unknown as {
                        Object: ObjectConstructor;
                    }
                ).Object;
                const foreign = Object.assign(new RealmObject(), {
                    count: 1
                }) as { count: number };
                const realmActivity = activity<{ count: number }>({
                    count: 0
                });

                realmActivity.update(foreign);
                foreign.count = 99;

                expect(realmActivity.value()).to.not.equal(foreign);
                expect(realmActivity.value().count).to.equal(1);
            } finally {
                iframe.remove();
            }
        });
    });

    it('watch()', () => {
        const initValue = 'hello';
        const updateValue = 'world';
        const { update, watch } = activity(initValue);
        const watchAction = sinon.fake();

        watch(watchAction);
        update(updateValue);

        expect(watchAction.calledTwice).to.be.true;
        expect(watchAction.firstCall.calledWith({ value: initValue })).to.be
            .true;
        expect(watchAction.secondCall.calledWith({ value: updateValue })).to.be
            .true;
    });
});
