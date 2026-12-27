import {
    RenderVariants,
    type RenderVariantsStoryProps,
    type Meta,
    type StoryObj
} from '@loom-js/storybook';

import { PinkButton } from '../../elements/pink-button';
import {
    PinkAlert,
    type PinkAlertProps,
    type PinkAlertState,
    type PinkAlertType
} from './pink-alert';

const meta: Meta = {
    title: 'Components/PinkAlert',
    component: RenderVariants(PinkAlert, ({ itemProps }) => ({
        itemProps,
        style: { display: 'grid', gap: '32px', justifyItems: 'start' }
    }))
};

export default meta;

type Story = StoryObj<RenderVariantsStoryProps<PinkAlertProps>>;

const STATES: (PinkAlertState | undefined)[] = [
    undefined,
    'info',
    'success',
    'warning',
    'danger'
];

const textButtons = (className?: string) => [
    PinkButton({ children: 'Action 1', className, isText: true }),
    PinkButton({ children: 'Action 2', className, isText: true })
];

const BUTTONS: Record<PinkAlertType, () => PinkAlertProps['buttons']> = {
    action: () => [
        PinkButton({
            children: 'Secondary call to action',
            className: 'is-full-width-mobile',
            isText: true
        }),
        PinkButton({
            children: 'Call to action',
            className: 'is-full-width-mobile',
            isSecondary: true
        })
    ],
    inline: () => textButtons(),
    standalone: () => textButtons(),
    sticky: () => textButtons('is-small')
};

// Every state of one type, as Pink's own catalog shows them.
const variants = (type: PinkAlertType): Story => ({
    args: {
        itemProps: STATES.map((state) => ({
            buttons: BUTTONS[type](),
            children: 'Some description about the alert sent to the user.',
            onDismiss: type === 'action' ? undefined : () => {},
            state,
            title: `This is ${state ? `an ${state}` : 'a default'} alert`,
            type
        }))
    }
});

export const Inline = variants('inline');
export const Standalone = variants('standalone');
export const Action = variants('action');
export const Sticky = variants('sticky');
