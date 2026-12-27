# @loom-js/pink

## 0.11.0

### Minor Changes

- 436fa6e: New `PinkAlert`: Pink's alert in its four types (`inline`, `standalone`, `action`, `sticky`) and five states (default, `info`, `success`, `warning`, `danger`). `children` is the message, with an optional `title`, `buttons`, `icon` and a dismiss button through `onDismiss`. `titleIs` sets the title's element.

## 0.10.6

### Patch Changes

- 3572c8f: `@loom-js/core` is now only a peer dependency of pink (`>=0.6.0 <1.0.0`), no longer also a regular dependency. Pink stops getting a version bump with every core release; it bumps only when core moves outside the peer range. npm and pnpm install the peer automatically.

## 0.10.5

### Patch Changes

- Updated dependencies [e7ddb1c]
  - @loom-js/core@0.22.3

## 0.10.4

### Patch Changes

- Updated dependencies [e106a6f]
  - @loom-js/core@0.22.2

## 0.10.3

### Patch Changes

- Updated dependencies [0f0a2bf]
  - @loom-js/core@0.22.1

## 0.10.2

### Patch Changes

- Updated dependencies [cbc2e1a]
- Updated dependencies [cbc2e1a]
  - @loom-js/core@0.22.0

## 0.10.1

### Patch Changes

- Updated dependencies [d4cb8bd]
  - @loom-js/core@0.21.0

## 0.10.0

### Minor Changes

- 82384fa: Pink now works alongside Tailwind CSS v4. Every rule in `pink.css` sits in one top-level `pink` layer, and the stylesheet opens with `@layer theme, base, pink, components, utilities;`. If you import `pink.css` before `tailwindcss`, Tailwind's preflight runs first and its utilities override pink. Without Tailwind, the cascade is the same as before.
  
  Breaking: CSS that wrote into pink's layer names (`@layer components { … }`) to slot into pink's cascade now creates its own top-level layer after `pink`. Move those rules into `@layer pink.components { … }`, or leave them unlayered.
  
  Class composition now uses `clsx` in place of `classnames`, so the runtime dependency changes. Class output is unchanged.

## 0.9.0

### Minor Changes

- a5eaa93: New `PinkModal`: Pink Design's modal as a loom component over a native `<dialog>` — a header with the title, an optional `description` and a close button, a `headerStart` slot before the title (pink's avatar spot), a content region, an optional footer, `isSeparateHeader`, and the `small` / `big` / `huge` size presets. `isOpen` drives `showModal()` / `close()`; `closeOnEscape` (default on) and `closeOnOutsideClick` (default off) pick the close paths, and every close reports through `onClose`. Opening focuses an `autofocus` element, else the first control in the content, else the footer's first button.

## 0.8.1

### Patch Changes

- Updated dependencies [8655203]
  - @loom-js/core@0.20.2

## 0.8.0

### Minor Changes

- 8c6d755: **BREAKING**: `PinkDropList` drops the `arrow`, `isBlockEnd` and `isInlineEnd` props and the `DropListArrow` enum. They were declared but never rendered — the classes they named belong to pink's `.drop` popover, which the component does not render — so nothing that used them changes appearance; remove the props.

### Patch Changes

- 8c6d755: Add the package README: purpose, install, one example, and links to the pink docs section and Storybook.

## 0.7.1

### Patch Changes

- d272a75: Export the code panel's highlighting contract: `Tokenize`, `CodeToken`, `TokenizeActivity` and `PinkCodePanelContentProps`, so a consumer wiring its own tokenizer can name the types `PinkCodePanel.Content` accepts.
- d272a75: `usePinkTheming` now applies every knob it declares: `avatarBgColor` reaches the avatar in both themes (the stylesheet reads a new `--avatar-bg-color` fallback), `cardBgColor` also applies under `.theme-dark`, and `textColor` sets the page text color for the app root's subtree. New `cardPaddingMobile` knob: the padding the card uses at pink's first breakpoint and below (`--card-padding-mobile`).

## 0.7.0

### Minor Changes

- 2573516: Pink now ships its own stylesheet and icon font. The Pink Design 1.0 source was adopted from the archived appwrite/pink repository (`scss/`, `icons/`, see `NOTICE`), and `build-package` compiles it to `dist/pink.css`. The compiled output matches `@appwrite.io/pink@1.0.0`, so nothing changes visually.
  
  **Breaking:** `@appwrite.io/pink` and `@appwrite.io/pink-icons` are no longer dependencies, and the `@loom-js/pink/styles/*` stylesheets (`code-panel-tabs`, `code-tokens`, `side-nav`) are now part of `pink.css`. Replace all of those imports with:
  
  ```ts
  import '@loom-js/pink/icons.css';
  import '@loom-js/pink/pink.css';
  ```

### Patch Changes

- Updated dependencies [8d15657]
  - @loom-js/core@0.20.1

## 0.6.3

### Patch Changes

- Updated dependencies [ee31880]
- Updated dependencies [6bd03e4]
- Updated dependencies [9aa8cc8]
  - @loom-js/core@0.20.0

## 0.6.2

### Patch Changes

- Updated dependencies [c0e32de]
  - @loom-js/core@0.19.0

## 0.6.1

### Patch Changes

- Updated dependencies [5344ec9]
  - @loom-js/core@0.18.0

## 0.6.0

### Minor Changes

- edd756b: Add `PinkCodePanel.Tabs`, a tab strip for the code panel header that switches between variants of the same code (e.g. npm/yarn/pnpm). It renders `<button role="tab">` items on pink's `.tabs` classes and follows a `selection` activity in place — panels sharing one activity switch together. `resolveCodePanelTab` gives the label a panel shows for a selection, falling back to the first tab. `PinkCodePanel.CopyButton` now also takes `text` as a getter, so it can copy the active variant at click time. The new `@loom-js/pink/styles/code-panel-tabs.css` sizes the strip to the header. Panels without tabs are unchanged.

## 0.5.3

### Patch Changes

- Updated dependencies [4342d4b]
- Updated dependencies [d461875]
  - @loom-js/core@0.17.1

## 0.5.2

### Patch Changes

- Updated dependencies [9382edd]
- Updated dependencies [64805bd]
  - @loom-js/core@0.17.0

## 0.5.1

### Patch Changes

- Updated dependencies [bb99ba4]
  - @loom-js/core@0.16.1

## 0.5.0

### Minor Changes

- db7f7bb: **Breaking:** `PinkButton` and `PinkToggleButton` items no longer take an `aria` prop. ARIA attributes are passed through `attrs` (`attrs=${{ 'aria-label': 'Close' }}`), which both components apply to the rendered element. An `aria` prop passed from untyped code is ignored, so its label stops rendering.

### Patch Changes

- Updated dependencies [db7f7bb]
  - @loom-js/core@0.16.0

## 0.4.1

### Patch Changes

- Updated dependencies [0aa8747]
- Updated dependencies [c9ac896]
- Updated dependencies [5a7945d]
  - @loom-js/core@0.15.0

## 0.4.0

### Minor Changes

- 728f825: Side-nav grouping support: `PinkSideNav` accepts a `top` value for arbitrary main-area content (takes precedence over the flat `topLinkProps` list); new `PinkCollapsible` — the upstream Collapsible ported to completion over the shipped `.collapsible` classes, as a single-item convenience form plus `List` and `Item` compound parts (`Item` owns the native `<details>`/`<summary>` disclosure — `buttonProps` render its header with an optional trailing label, `contentProps` style its content region, and `isDisabled` renders non-interactive `<div>`s); `PinkDropList.Item` is exported for mixed-content drop lists. A `styles/side-nav.css` stylesheet aligns collapsible group headers inside `.side-nav` with the drop buttons' inline padding.

### Patch Changes

- Updated dependencies [5c6c503]
  - @loom-js/core@0.14.2

## 0.3.9

### Patch Changes

- Updated dependencies [a744bd2]
  - @loom-js/core@0.14.1

## 0.3.8

### Patch Changes

- Updated dependencies [43a5141]
  - @loom-js/core@0.14.0

## 0.3.7

### Patch Changes

- Updated dependencies [6c7c17e]
  - @loom-js/core@0.13.0

## 0.3.6

### Patch Changes

- Updated dependencies [9de512d]
- Updated dependencies [4951281]
- Updated dependencies [28ce5ee]
- Updated dependencies [6c33262]
  - @loom-js/core@0.12.0

## 0.3.5

### Patch Changes

- Updated dependencies [e8f9708]
  - @loom-js/core@0.11.0

## 0.3.4

### Patch Changes

- Updated dependencies [46f783b]
  - @loom-js/core@0.10.1

## 0.3.3

### Patch Changes

- Updated dependencies [3675b08]
- Updated dependencies [cdcc0ed]
- Updated dependencies [cdcc0ed]
  - @loom-js/core@0.10.0

## 0.3.2

### Patch Changes

- Updated dependencies [946c525]
    - @loom-js/core@0.9.1

## 0.3.1

### Patch Changes

- Updated dependencies [a4c3cb0]
- Updated dependencies [a4c3cb0]
- Updated dependencies [a4c3cb0]
    - @loom-js/core@0.9.0

## 0.3.0

### Minor Changes

- e5f1fa2: Add `PinkInlineCode` — an inline code element (`<code class="inline-code">`) over the upstream appwrite/pink `.inline-code` styles, for highlighting short code snippets within a sentence.
- 4dbd615: Add the `PinkCopyToClipboard` behavior — a host around any children that copies `text` on activation and shows `copiedChildren` plus a tooltip label while copied — with `PinkCopyButton` (icon-only button or anchor over it) and `PinkCodePanel.CopyButton`, its header-end composition for code panels.
- 976b5b3: Add themed syntax highlighting to `PinkCodePanel.Content` without a tokenizer dependency: `language` plus a `tokenize` lazy-import activity (e.g. `@loom-js/highlight`'s `codeTokenizer()`) render each line as `code-token` spans classed by kind, colored through the `--p-code-token-<kind>` variables in the new `@loom-js/pink/styles/code-tokens.css` (Ayu Dark preset with brand-tinted keyword/constant kinds; an AA-safe light counterpart). Lines render plain until the tokenizer lands; server renders and hydration wait for it. Panels without `language`/`tokenize` are unchanged. The theme file also anchors the dark panel background that upstream pink 1.0 leaves undefined.
- e5f1fa2: Add `PinkTable` — a compound table component over the upstream appwrite/pink `.table*` styles: `PinkTable` (root, with the upstream layout/scroll/vertical modifiers) plus `Head`/`Body`/`Foot`, `Row`, `HeadCol`/`Col`, and `Wrapper` sub-components, all `is`-polymorphic. Rendering table-part roots and dynamic row lists requires `@loom-js/core`'s table-aware template parsing (first published in the release containing that fix); on older cores, table markup degrades exactly as it did before that fix.

### Patch Changes

- 4dbd615: Fix `PinkInlineCode` rendering template whitespace around its children (pink styles `code` as `white-space: pre-wrap`), which showed up as padding and line breaks around inline code.
- Updated dependencies [4dbd615]
- Updated dependencies [4a43f75]
- Updated dependencies [4a43f75]
- Updated dependencies [32c3a87]
    - @loom-js/core@0.8.0

## 0.2.1

### Patch Changes

- b547065: `PinkButton` drops its conditional style-omission workaround and passes its custom-property style array through unconditionally — `@loom-js/core` now guarantees an empty-resolving style value leaves no `style` attribute behind. No API change.
- d032619: Migrate off `@loom-js/core`'s removed deprecated aliases (`ComponentProps` → `ComponentOutputProps`) and convert all pass-through components to core's new `simple()` factory, which guarantees implementations a props object under the new conditional props typing (all-optional-props components now accept propless calls). `PinkTag` keeps its `.Tag` property via `Object.assign`. No behavior change for existing callers.
- Updated dependencies [9e78b34]
- Updated dependencies [b0d0d35]
- Updated dependencies [542dd65]
- Updated dependencies [d032619]
- Updated dependencies [2f3f84c]
- Updated dependencies [b547065]
- Updated dependencies [406c309]
- Updated dependencies [9def3e9]
- Updated dependencies [b8f994b]
- Updated dependencies [00a0855]
- Updated dependencies [64c8ea2]
- Updated dependencies [9cc3552]
- Updated dependencies [4d3625c]
    - @loom-js/core@0.7.0

## 0.2.0

### Minor Changes

- b7a1eb7: Pink is converted to element syntax end to end, and the `@loom-js/tags` wrapper layer it sat on is retired — `@loom-js/tags` is no longer a dependency, and `packages/tags` is deleted from the repository.

    **Migration in one line:** compose in markup; where a component must travel as a value (an `is=` prop, a render callback, a props transformer), use core's `el(tagName)` — and pass arbitrary attributes/listeners through `attrs`/`on` instead of stray flat props.

    **Breaking changes:**

    - **`PinkDynamicProps` is honest now:** `is` is typed `Component` (the `| any` is gone) and the index signature is removed. Arbitrary attribute passthrough is the `attrs` prop; listeners are `on`. Stray flat keys no longer silently forward.
    - **`PinkGridBox` no longer forwards `item`/`itemProps` to a tags `Ul` root.** Callers author their items (e.g. map to `el('li')`-wrapped children).
    - **`PinkButton` props are local** (no tags `ButtonProps` inheritance). The root-element contract is documented on `href`: set → `<a>` root (takes `target`, default `_self`); unset → `<button>` root (takes `type` — now the literal union `'button' | 'reset' | 'submit'`, not the tags `ButtonType` enum — plus `disabled`, `title`, `aria`). Root-specific props on the other root are dropped, as the old code already did silently.
    - **`PinkInteractiveTag`** gains a typed `disabled`; its `attrs` entries override the root defaults (`type="button"` / `href` + `target="_self"`).
    - **List hosts own their markup:** `PinkButtonsList`, `PinkAvatarGroup`, `PinkDropList`, `PinkTabs`, and `PinkToggleButton` render owned `<ul>`/`<li>` templates. Their public `itemProps`/`listItemProps` APIs are unchanged, but tags-typed item shapes are replaced by local ones (`DropListItemProps`, `LinkItemProps`, avatar/toggle item props) — flat props outside those shapes no longer pass through.
    - **Prop types across the package** move from tags types (`DivProps`, `ImgProps`, `SpanProps`, `SectionProps`, `UlProps`, `LinkProps`) to core `ComponentInputProps`-based shapes; `withIcon`'s `iconProps` is `ComponentInputProps`.

    Every converted component is DOM-parity-proven byte-equal against its pre-conversion output.

    **For the `@loom-js/tags` owner** (run once, after this releases):

    ```
    npm deprecate '@loom-js/tags' 'Retired: element syntax in @loom-js/core replaces the tag wrappers — compose markup in component templates, and use core el(tagName) / RouteLink / Svg / Picture where an element must travel as a value. See the @loom-js/core README.'
    ```

    **Versioning note:** this release ships as **0.2.0**, not 1.0.0 — the registry holds an accidental `@loom-js/pink@1.0.0` from May 2024 (npm never lets a version number be reused, and that artifact is now deprecated), and the package deliberately stays pre-1.0 while in beta. Breaking changes land on minor bumps for as long as the 0.x line lasts.

- b7a1eb7: `PinkGridHeader` now takes its columns as named slots instead of the `gridCol1`–`gridCol4` object props:

    ```ts
    html`
        <${PinkGridHeader}>
            <h2 slot="col1" class="grid-header-col-1">Databases</h2>
            <${PinkButton} slot="col2" className="grid-header-col-2">…</>
        </>
    `;
    ```

    Breaking for `PinkGridHeader` consumers: the `gridColN` props (and their `is`/default-element indirection) are gone — label your own elements with `slot="col1"`…`slot="col4"` and place the pink grid classes (`grid-header-col-1`…`-4`) on them directly. `PinkGridHeaderProps` stays `Omit<HeaderProps, 'children'>`: native header attributes still pass through exactly as on a tags component (`attrs`, `on`, and top-level `className`/`id`/`style`).

### Patch Changes

- b7a1eb7: `PinkGridHeader` forwards its header props to `Header` via the new spread form (`...${{ attrs, id, on, style }}`) instead of enumerating them. No behavior change — the rendered DOM is byte-identical — but this release requires a `@loom-js/core` with spread-prop support.

## 0.1.2

### Patch Changes

- 8d36e85: @loom-js/loom:

    - Set custom style of italic node in rich text component & some minor cleanup.
    - Fixed the width of the side nav skeleton loader.
    - Update aside & side navigation behavior - will be scrollable when nav is taller than the screen & sticky when scrolling main content.
    - Add Github logo SVG to the layout header.
      @loom-js/core:
    - Update attribute update logic for style attribute - will now call `style.setProperty` when the property value is zero.
      @loom-js/pink:
    - `PinkSideNav` now uses `Nav` instead of `Div` as its default dynamic root node - updated for better semantics.
    - Add `display: contents` to `PinkTopNav` to more easily style their contents for flex alignment.
      @loom-js/tags:
    - Cleanup (remove) expected prop `title` from `Link` - can be passed w/ prop`attrs`.

    Add new environment variable for setting the Contentful GraphQL query variable for fetching preview vs. published content & connect them to the appropriate environments.

- Updated dependencies [8d36e85]
    - @loom-js/core@0.5.2
    - @loom-js/tags@0.0.18

## 0.1.1

### Patch Changes

- 97df6b7: New utils, app enhancements, core fixes, and pink improvements.
- Updated dependencies [97df6b7]
    - @loom-js/core@0.5.1
    - @loom-js/tags@0.0.17

## 0.1.0

### Minor Changes

- 41f2d14: Significant updates to core routing including refactoring exports into a class-based singleton & adding `createRoutes` which sets up app routing for pages using lazy loading, supporting code splitting.

    Pink Storybook stories completed for existing & newly added pink components while fixing a bunch of type errors and successful deployed builds.

    Added a new block component, footer, to tags' blocks.

### Patch Changes

- Updated dependencies [41f2d14]
    - @loom-js/core@0.5.0
    - @loom-js/tags@0.0.16

## 0.0.15

### Patch Changes

- 1203343: Build fixes & more pink stories.
- Updated dependencies [1203343]
    - @loom-js/core@0.4.1
    - @loom-js/tags@0.0.15

## 0.0.14

### Minor Changes

- d4c1db8: Storybook added for @loom-js/pink & other minor updates

### Patch Changes

- Updated dependencies [d4c1db8]
    - @loom-js/core@0.4.0
    - @loom-js/tags@0.0.14

## 0.0.13

### Patch Changes

- 6937dc7: Resolve distribution files for inclusion
- Updated dependencies [6937dc7]
    - @loom-js/core@0.3.28
    - @loom-js/tags@0.0.13

## 0.0.12

### Patch Changes

- f6da399: CI & Package fixes.
- Updated dependencies [f6da399]
    - @loom-js/core@0.3.27
    - @loom-js/tags@0.0.12

## 0.0.11

### Patch Changes

- 6f3451c: Get all packages and apps to play well together in a monorepo setting using turbo repo for task orchistration.
- 8f1c5a0: Get all packages and apps to play well together in a monorepo setting using turbo repo for task orchistration.
- Updated dependencies [6f3451c]
- Updated dependencies [8f1c5a0]
    - @loom-js/tags@0.0.11
    - @loom-js/core@0.3.26
