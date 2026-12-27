import { component, el } from '@loom-js/core';
import { PinkContainer } from '@loom-js/pink';
import classNames from 'classnames';

import { ContentUpdateNotice } from '@/app/components/content-update';
import { DocsSearchHost } from '@/app/components/search';
import { SiteHeader } from '@/app/components/site-header';

// The page frame. It has no signals of its own — the header, search host
// and update notice own theirs — so a page whose content is static can hydrate as islands.
const PageLayout = component(
    (html, { children, className, style: theme }) => html`
        <div
            id="layout"
            class=${classNames('body-text-1', className)}
            style=${[theme, 'height: 100%']}
        >
            ${SiteHeader()} ${DocsSearchHost()} ${ContentUpdateNotice()}
            <main>${children}</main>
            <${PinkContainer} is=${el('footer')}>© ${new Date().getFullYear()}</>
        </div>
    `
);

export default PageLayout;
