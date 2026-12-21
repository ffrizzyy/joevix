# Manual accessibility and usability checklist

**Status: not yet run.** This checklist is for the maintainer or a helper to run by hand before
the accessibility and usability work is considered complete. Automated CI passes axe-core and
Playwright checks, but those cannot exercise a real screen reader, Windows High Contrast
display, Firefox permission prompt, browser shortcut UI, or people.

Record the build and browser versions at the top of your notes:

- Date:
- Tester:
- Commit tested (`git rev-parse --short HEAD`):
- Chrome/Edge/Brave version:
- Firefox version:
- Screen reader and version:
- OS and contrast theme:

## Build and load the extension

The packaged archives in `releases/v1.0.6/` were built before FR-24 (layout presets), FR-25
(density), FR-42 (theme sync), and A09 (diagnostic log). Test the current `main` build:

```bash
pnpm install
pnpm build           # Chrome/Edge/Brave: .output/chrome-mv3
pnpm build:firefox   # Firefox: .output/firefox-mv3
```

- **Chrome, Edge, or Brave:** open `chrome://extensions`, enable **Developer mode**, choose
  **Load unpacked**, and select `.output/chrome-mv3`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**,
  and select `.output/firefox-mv3/manifest.json`. Firefox removes temporary add-ons when the
  browser closes.

Test page: a Genius lyrics page such as
`https://genius.com/Queen-bohemian-rhapsody-lyrics`. Open the Joevix toolbar popup, choose
**Turn on for this site**, and accept the browser's permission prompt. Use a fresh browser
profile, or **Options -> Data and privacy -> Delete all my data**, between testers.

> Reorder caveat: live Genius pages currently expose a block-level `main`, so **Move up /
> Move down** is disabled there. **Hide / Show** and **Content width** still work. Automated
> tests cover reorder with a flex/grid fixture. In the checks below, record when a move control
> is unavailable and continue with the hide/show checks; record the same limitation in the
> usability test instead of coaching around it.

---

## 1. Screen reader pass (NVDA or VoiceOver)

Use NVDA on Windows with Chrome (and Edge or Firefox if available), or VoiceOver on macOS with
Chrome or Firefox. Use focus mode where needed so arrow keys reach the in-page edit controls.

### 1a. Options tabs and new controls

1. Open **Options** from the popup settings button. Confirm the page title and each tab are
   announced: **Themes**, **Sites**, **Data and privacy**, **About**, with the selected state.
2. With focus on a tab, press `ArrowRight`, `ArrowLeft`, `Home`, and `End`. Focus and selection
   move together; the tab name, selected state, and position are announced, and the matching
   panel is shown.
3. Press `Tab` from the tab list: focus enters the active panel. `Shift+Tab` returns to the
   selected tab.
4. **Themes:** open **New theme** or **Edit** a custom theme. Confirm the name field, presets,
   six color-role buttons (pressed state announced), color wheel (arrow keys adjust hue and
   saturation and its label updates), hex/RGB/HSL fields, contrast result, preview, typography
   controls, **Save theme**, and **Cancel** are reachable and named. Cancel returns to the
   Themes panel without losing focus in an unexpected place.
5. **Sites:** confirm the **Default layout** group is announced with its label, each of
   **Single column / Two columns / Focus** announces pressed state, and duplicate theme /
   delete site icon buttons include their target name.
6. **Data and privacy:** confirm the privacy text and keys are readable in sequence, **Sync
   themes** is announced as a switch with an on/off state, and **Export backup**, **Import
   backup**, **Export JSON**, **Export text**, **Clear log**, and **Delete all my data** have
   names. Trigger a harmless action (for example **Export backup** or **Clear log**) and
   confirm its status message is announced.
7. **About:** confirm version and text are read in order.

| Check                                               | Pass / Fail | Notes |
| --------------------------------------------------- | ----------- | ----- |
| Tabs have names, roles, selected state              |             |       |
| Arrow/Home/End keys move focus and selection        |             |       |
| Tab enters the active panel; no keyboard trap       |             |       |
| Theme editor controls and color wheel are usable    |             |       |
| Sites layout/density and icon buttons are named     |             |       |
| Data and privacy controls, switch, and notices work |             |       |

### 1b. In-page edit bar, live announcements, and focus restoration

1. On the enabled Genius lyrics page, start edit mode from the popup **Edit layout** button or
   `Alt+Shift+E`. Tab through the edit bar: **Done**, **Undo**, **Redo**, **Reset**,
   **Sections** (`aria-expanded` announced), and the **Content width** slider when the panel is
   open. Each control has a clear name.
2. Activate **Sections** with the keyboard. Confirm the panel expands and the section list is
   announced as **Sections**. Each row reads its section label, a **Not found on this page**
   note where applicable, and its **Move up / Move down / Hide or Show** button names include
   the section label. Disabled move buttons are announced as unavailable.
3. Toggle **Hide** / **Show** on a section. Confirm the polite live region announces **Section
   hidden** or **Section shown** and focus stays on the toggle or within that row.
4. If **Move down** or **Move up** is enabled, activate it with the keyboard. Confirm the live
   region announces **Section moved to position N**, the section really moves in the page, and
   focus stays on a control in the same section's row so repeated presses work. Repeat once
   with the opposite direction.
5. Adjust the **Content width** slider with arrow keys. Confirm its label and current pixel
   value are announced and the page updates.
6. Use **Undo** and **Redo**. Confirm they restore and re-apply the layout and their disabled
   state updates.
7. Press `Escape`, then repeat and activate **Done**. The edit bar disappears; focus is not
   trapped in the removed shadow host, the next `Tab` continues through page content, and no
   edit controls remain exposed to the screen reader. Check that the saved layout persists
   after a reload.
8. Toggle edit mode with `Alt+Shift+E`; confirm it opens and closes without leaving focus in
   dead controls. Check **Reset this site** in the popup afterwards.

| Check                                                         | Pass / Fail | Notes |
| ------------------------------------------------------------- | ----------- | ----- |
| Edit bar controls are reachable, named, and in a usable order |             |       |
| Sections panel expands and rows read label + action + state   |             |       |
| Hide/Show and Move announce through the live region           |             |       |
| Focus stays in the same row after move, hide, or show         |             |       |
| Undo, Redo, Reset, and slider state are announced             |             |       |
| Escape/Done removes the edit bar and restores normal tab flow |             |       |

---

## 2. Forced-colors / High Contrast visual check

Use Windows **Settings -> Accessibility -> Contrast themes** with at least one dark and one
light theme (for example Aquatic and Desert). As a secondary check, use DevTools Rendering ->
**Emulate CSS media feature `forced-colors: active`**. A real high-contrast display is preferred.

Inspect each surface below with the keyboard as well as the mouse:

1. **Popup:** theme tiles (selected tile is distinguishable from unselected), System/custom
   add tile, text-size value and +/- buttons, layout and density segmented options (pressed
   state clear), **Edit layout**, **Reset this site**, footer icon buttons, welcome card,
   permission-denied or missing-theme notices, status chip.
2. **Options:** header, all four tabs (selected tab visible), theme cards and icon buttons,
   theme editor (inputs, preset chips, color-role buttons, color wheel and handle, hex/RGB/HSL
   fields, contrast result, preview text, typography controls, Save/Cancel), Sites (default
   layout buttons, switch, site cards), Data and privacy (privacy text, sync switch, warning
   notice, diagnostic-log buttons, export/import buttons, danger buttons), About.
3. **In-page edit bar** on the enabled lyrics page: toolbar, section rows, move/hide/show icon
   buttons, disabled buttons, width slider, and the dashed section outlines over the page.
4. **Focus and states:** every focused control shows a visible focus indicator; disabled
   controls are distinguishable; success/error/warning notices are readable; nothing becomes
   white-on-white, black-on-black, or loses its border or icon; no text is clipped.

| Surface / check                                          | Pass / Fail | Notes |
| -------------------------------------------------------- | ----------- | ----- |
| Popup tiles, options, buttons, notices                   |             |       |
| Options tabs, theme editor, color wheel, log buttons     |             |       |
| Edit bar, row controls, width slider, outlines           |             |       |
| Focus ring and selected/pressed/disabled states          |             |       |
| Tested in at least one dark and one light contrast theme |             |       |

---

## 3. Firefox install and permission flow

1. Build with `pnpm build:firefox`, open `about:debugging#/runtime/this-firefox`, load
   `.output/firefox-mv3/manifest.json` as a temporary add-on, and confirm Joevix appears with
   the expected version and toolbar button.
2. Open a Genius lyrics page and click the Joevix toolbar button. Confirm the popup shows the
   site and **Turn on for this site**.
3. Click **Turn on for this site**. On the Firefox permission prompt, confirm it asks only for
   the Genius origin (not all sites). Choose **Cancel** first: the page is unchanged and the
   popup reports that Joevix cannot change the site without access.
4. Click **Turn on** again and allow. Confirm the selected theme is applied to the page, the
   popup updates, and the theme survives a page reload while the temporary add-on is loaded.
   Repeat the prompt with **Options -> Data and privacy -> Sync themes** if Firefox sync is
   available or unavailable, and confirm the local-fallback notice when sync is unavailable.
5. In the popup choose **Reset this site**, reload, and confirm the page returns to normal
   styling and the site shows as not enabled. Then enable it again and confirm the permission
   prompt reappears.
6. Open **Options -> Data and privacy -> Delete all my data** and confirm it asks for
   confirmation, clears settings and the diagnostic log, and removes site access. In
   `about:addons -> Joevix -> Permissions`, confirm no host access remains. Reloading the page
   should show no theme and no edit bar.
7. Confirm **about:addons -> gear -> Manage Extension Shortcuts** lists the three Joevix
   commands, then run the shortcut checks in section 4.

| Check                                                   | Pass / Fail | Notes |
| ------------------------------------------------------- | ----------- | ----- |
| Temporary add-on loads with name and version            |             |       |
| Permission prompt names only the requested origin       |             |       |
| Denial leaves the page unchanged with a clear message   |             |       |
| Grant applies the theme and survives reload             |             |       |
| Reset revokes access and re-prompts on the next enable  |             |       |
| Delete all my data clears storage, log, and host access |             |       |
| Firefox shortcut UI lists the three commands            |             |       |

---

## 4. Shortcut remapping

1. Open the browser shortcut UI:
   - Chrome: `chrome://extensions/shortcuts`
   - Edge: `edge://extensions/shortcuts`
   - Brave: `brave://extensions/shortcuts`
   - Firefox: `about:addons -> gear -> Manage Extension Shortcuts`
2. Confirm the defaults: `Alt+Shift+J` opens the popup, `Alt+Shift+E` toggles edit mode, and
   `Alt+Shift+T` cycles the theme on the active site.
3. On an enabled Genius lyrics tab, press each default shortcut and confirm:
   - `Alt+Shift+J` opens the Joevix popup;
   - `Alt+Shift+E` opens the edit bar, and pressing it again closes it without saving;
   - `Alt+Shift+T` moves to the next theme and the change persists in the popup.
4. Remap each shortcut to a different browser-accepted combination (for example
   `Ctrl+Shift+Y`, `Ctrl+Shift+U`, `Ctrl+Shift+I` where unused). Confirm the new keys work and
   the old keys do nothing. Remap at least one command in both Chrome and Firefox.
5. On a page that is not enabled, or a non-Genius site, confirm the popup shortcut still opens
   while the edit and theme shortcuts make no unexpected change. Restore the shortcuts to
   defaults when finished.

| Browser | Command     | Default works | Remapped works | Old key inactive | Notes |
| ------- | ----------- | ------------- | -------------- | ---------------- | ----- |
| Chrome  | Open popup  |               |                |                  |       |
| Chrome  | Toggle edit |               |                |                  |       |
| Chrome  | Cycle theme |               |                |                  |       |
| Firefox | Open popup  |               |                |                  |       |
| Firefox | Toggle edit |               |                |                  |       |
| Firefox | Cycle theme |               |                |                  |       |

---

## 5. Five-person usability test (spec 7.5)

### Setup

- Recruit **five people who have not seen Joevix before**. Use a fresh browser profile for each
  participant or **Delete all my data** between sessions; keep the browser zoom at 100%.
- Load the current build, open a Genius lyrics page, and leave Joevix not yet enabled for that
  site. Have a second tab or a note ready for recording.
- Read this introduction: "I am testing how easy Joevix is to use, not you. I will give you a
  few short tasks. Please work as you normally would and think aloud if you are comfortable.
  I cannot help until the end. There are no wrong answers."
- Do not demonstrate, point, or name UI locations. If a participant asks for help, say "What
  would you try next?" and record that a prompt was needed. Stop a task after 2 minutes or
  when the participant gives up.
- No page text, browsing history, or personal data is collected by the extension. Get consent
  before recording audio or screen; keep participant notes anonymous (P1-P5).

### Tasks

| #   | Task (read aloud)                                                                  | Success looks like                                                                                                                  | Time limit |
| --- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 1   | "Make this page dark."                                                             | Site is enabled and the page uses a dark theme; if the welcome card appears, accepting it also counts if the page ends dark.        | 2 min      |
| 2   | "Pick a custom color for the page's links or background and keep it."              | A custom theme is created or edited, with at least one changed color, saved, and applied to the page.                               | 3 min      |
| 3   | "Move the Lyrics section, for example above Song info. Do not finish editing yet." | The Lyrics section is moved (or, if Move is disabled, record exactly what the participant sees and whether they hide/show instead). | 2 min      |
| 4   | "Undo that last layout change."                                                    | The previous order is restored with Undo/Redo or Reset while the layout is not left changed.                                        | 1 min      |
| 5   | "Reset the layout back to how it started and finish."                              | Page layout returns to default and the edit bar closes; **Done** or save confirms the reset.                                        | 2 min      |

Task 1 success also records the time from opening the popup to the dark theme appearing;
the success criterion is a median under 30 seconds across the five participants.

### Recording sheet

Use **Y** = finished unaided, **A** = finished after a prompt (counts as not unaided), **N** =
not finished.

| Participant | Browser / OS | Task 1 (time) | Task 2 | Task 3 | Task 4 | Task 5 | Notes on confusion |
| ----------- | ------------ | ------------- | ------ | ------ | ------ | ------ | ------------------ |
| P1          |              |               |        |        |        |        |                    |
| P2          |              |               |        |        |        |        |                    |
| P3          |              |               |        |        |        |        |                    |
| P4          |              |               |        |        |        |        |                    |
| P5          |              |               |        |        |        |        |                    |

| Metric                                       | Result | Target                               |
| -------------------------------------------- | ------ | ------------------------------------ |
| Median Task 1 time (popup open to dark page) |        | Under 30 seconds                     |
| Participants unaided on Task 1               |        | At least 4 of 5                      |
| Participants unaided on Task 2               |        | At least 4 of 5                      |
| Participants unaided on Task 3               |        | At least 4 of 5                      |
| Participants unaided on Task 4               |        | At least 4 of 5                      |
| Participants unaided on Task 5               |        | At least 4 of 5                      |
| Task 3 reorder available on the live page    |        | Record; note known Genius limitation |

### Confusion log

For each hesitation, wrong turn, or failure, note the participant, task, what they said or
did, and the smallest UI or copy change that would have prevented it.

| Participant | Task | Observation | Suggested fix | Owner / PR |
| ----------- | ---- | ----------- | ------------- | ---------- |
|             |      |             |               |            |
|             |      |             |               |            |

Brief debrief after all tasks:

- What did you expect Joevix to do before you first opened it?
- Which step was least clear, and what would have made it clearer?
- Would you use this on a site you visit often? Why or why not?

Record any failure against the target as an issue before calling the pass complete. Re-run
affected tasks with new participants after fixing confusion points.

---

## Sign-off

| Section                                | Result (Pass / Fail / Partial) | Tester | Date |
| -------------------------------------- | ------------------------------ | ------ | ---- |
| 1. Screen reader (options + edit bar)  |                                |        |      |
| 2. Forced colors / High Contrast       |                                |        |      |
| 3. Firefox install and permission flow |                                |        |      |
| 4. Shortcut remapping                  |                                |        |      |
| 5. Five-person usability test          |                                |        |      |

This checklist has not been performed by an automated agent. Update this file or the linked
records with results only after a person has actually run the checks.
