# Layout editing (M5)

Edit mode is the only place where a page can be rearranged. It is entered from the popup's
**Edit layout** button, which is enabled when the site is on and a bundled adapter matches the
page, or with `Alt+Shift+E` (FR-47). The shortcut toggles: pressing it again cancels the session.
The popup's **Edit layout** button starts it; **Escape** cancels.

## In the page

- Declared sections get a dashed outline and a floating label. The page stays interactive.
- A bar at the bottom holds **Done**, **Undo**, **Redo**, **Reset**, and **Sections**.
  **Sections** opens the list, which has a reading-width slider and one row per section.
- **Move up / Move down** buttons are the keyboard-equal alternative to dragging. Dragging a
  row onto another row in the same movable group reorders it. Only sections CSS can actually
  move are draggable; the rest can be hidden, and say so in a notice.
- **Hide / Show** writes the section to the saved `hidden` list. Hiding is always available.
- Moving, hiding, and showing a section updates a polite live region ("Section moved to
  position 2", "Section hidden"), so the result is announced without moving focus. Buttons have
  visible focus rings, and the bar and panel follow forced-colors mode.
- **Reset** returns the draft to adapter defaults, not to the last save.
- **Done** saves once, closes edit mode, and keeps the result. **Escape** leaves without
  saving and restores the last saved layout. Undo history is 20 steps and is cleared when the
  session ends (ADR-10).

## What is saved

Only three fields on the site record (spec 5.1):

| Field            | Meaning                                                        |
| ---------------- | -------------------------------------------------------------- |
| `order`          | Adapter section keys; unknown keys are dropped on save         |
| `hidden`         | Subset of `order`                                              |
| `contentWidthPx` | Reading width, 480–1200; 720 leaves the page's own width alone |

The content script sends one typed `layout-save` message. The service worker re-resolves the
keys against the adapter, drops anything stale, writes storage, and resyncs open tabs for the
site. No selector or page content is stored. An order equal to the adapter's declared order is
stored as `[]`, so CSS `order` rules stay off until a section actually moves; this keeps
undeclared siblings in place.

## Why some sections cannot move

The engine never touches the DOM (ADR-6). CSS `order` reorders **direct children** of an
already flex or grid parent. A section is movable only when:

1. the adapter container computes to `display: flex` or `display: grid`, and
2. the section resolves to exactly one element, and
3. that element's parent is the container.

Everything else is hide-only. In practice, Genius lyric pages (the first bundled adapter) have
a block container and nested lyric blocks, so they support hide/show and width but not move.
The UI states this rather than silently doing nothing or forcing a layout change that could
break the page.

## Layout presets (FR-24)

Each site has an optional layout preset. **Single column** is the natural page flow (the default).
**Two columns** and **Focus** place visible adapter sections with CSS grid only; no node is moved,
copied, or removed, and no section is hidden to make a preset fit.

- The popup's **Layout** control sets a per-site choice: **Default** (follow the global default),
  **Single column**, **Two columns**, or **Focus**.
- **Options → Sites → Default layout** sets the global default for sites that chose **Default**.
  A per-site override always wins and does not change when the global default changes.
- A preset only places sections that resolve to exactly one element which is a direct child of
  the adapter container. Repeated, nested, or missing sections are skipped and stay in their
  natural flow.
- At least two visible placeable sections are required; otherwise the preset is not applied and
  the popup says the page does not have enough movable sections. When some sections are skipped,
  the popup says so while the rest are placed.
- Placement rules live inside `@media (min-width: 760px)` so narrow screens keep a readable
  single-column flow. Reading width and spacing stay separate controls.
- Section reports include `layoutApplied` and `layoutSkipped`, so the popup can show those
  notices without storing any page content.

## Spacing density (FR-25)

Each site also has a three-step spacing density chosen in the popup's **Spacing** control:

- **Cozy** (default) leaves the page's own spacing untouched.
- **Compact** sets the container's `row-gap` to 4px and direct-child `padding-block` to 4px.
- **Roomy** sets `row-gap` to 16px and direct-child `padding-block` to 12px.

Density is vertical-only CSS scoped to the adapter container and its direct children. It never
changes width, order, or visibility, works alongside any layout preset, and persists per site
until the site is reset. Reading width remains a separate control in edit mode.

## Code map

| File                            | Role                                                       |
| ------------------------------- | ---------------------------------------------------------- |
| `src/core/layout/editor.ts`     | Pure draft, history, move, hide, width transitions         |
| `src/core/layout/edit-ui.ts`    | Shadow-root bar, section list, drag, width slider          |
| `src/core/layout/detect.ts`     | Section detection and `planLayoutPreset()`                 |
| `src/core/layout/sections.ts`   | `buildLayoutCss()`, presets, density, and selector safety  |
| `src/entrypoints/inject.ts`     | Session lifecycle, section marking, apply/report           |
| `src/entrypoints/background.ts` | `set-layout`, `set-default-layout`, `set-density`, layout save|
| `src/entrypoints/popup/app.tsx` | Per-site layout/density controls and preset notices        |
| `src/entrypoints/options/app.tsx` | Global default layout control                            |

Unit tests cover the transitions, history cap, CSS scoping, width bounds, preset placement,
density rules and the DOM interactions (`tests/unit/editor.test.ts`, `edit-ui.test.ts`,
`sections.test.ts`, `detect.test.ts`). The Playwright suite drives a synthetic Genius lyric
fixture through reorder, hide, width, Done, Escape, and reload (`tests/e2e/edit.spec.ts`),
presets, override precedence, notices, and persistence (`tests/e2e/layout.spec.ts`), and
three-step density persistence and reset (`tests/e2e/density.spec.ts`); see
[`testing.md`](./testing.md).

## Diagnostics

If edit mode is unavailable, open the popup and use **Copy diagnostics**. It reports the adapter
id and version, the effective layout preset, how many sections were found, and the adapter labels
that did not match, without including page text. `get-diagnostics` reads the last in-memory section
report for the tab; the report is rebuilt on every page load.
