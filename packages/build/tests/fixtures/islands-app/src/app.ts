import { activity, component, locationEffect } from '@loom-js/core';

import { Disclosure, Paragraph } from './components/Disclosure';
import { FilterLayout } from './components/Filters';
import { Glossary } from './components/Glossary';
import { Chooser } from './components/Picker';
import { SearchTrigger } from './components/SearchTrigger';
import { ThemeToggle } from './components/ThemeToggle';
import { TopicBody } from './components/TopicBody';

// Updated from the browser, so a subscription to it is interactivity.
const counter = activity(0);

const pageFor = (pathname: string) => {
    switch (pathname) {
        case '/docs/a':
            return [
                SearchTrigger(),
                TopicBody(),
                ThemeToggle({ initial: 'dark' }),
                Disclosure({
                    children: [
                        Paragraph({ text: 'one' }),
                        Paragraph({ text: 'two' })
                    ]
                })
            ];
        case '/search':
            return [FilterLayout(), Chooser()];
        case '/legal':
            return 'Terms apply.';
        case '/glossary':
            return Glossary();
        case '/app':
            return counter.effect(({ value }) => `count ${value}`);
        default:
            return 'home';
    }
};

export const App = component(
    (html) => html`
        <main>${locationEffect(({ value }) => pageFor(value.pathname))}</main>
    `
);
