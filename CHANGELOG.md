# Changelog

All notable changes to Joevix are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and releases use semantic versioning.

## [Unreleased]

### Added

- **Layout presets (FR-24):** Single column, Two columns, and Focus, selectable per site in the
  popup or as a global default under Options → Sites. Presets use CSS grid only, never hide or
  move page content, skip unsupported sections with a popup notice, and apply only on screens
  760 px and wider.

- **Spacing density (FR-25):** A three-step per-site density in the popup — Cozy (natural),
  Compact, and Roomy — adjusts vertical spacing between sections with CSS only and never
  hides content or changes reading width.

- **Optional theme sync (FR-42):** Off by default. Turning on **Sync themes** in Options → Data
  and privacy copies only your custom themes through the browser's sync storage; sites,
  settings, and page data stay on the device. Last write wins; if sync is unavailable or the
  snapshot exceeds the per-item quota, themes stay local with a notice. Importing a backup never
  enables sync, and **Delete all my data** removes the synced copy too.

- **Diagnostic log (A09):** A local ring buffer keeps the last 100 adapter-detection,
  apply/injection, storage, and quota events from the last 30 days. Events store only the kind,
  timestamp, page origin, and adapter id — never page text. Options → Data and privacy exports
  the log as JSON or plain text and can clear it; **Delete all my data** clears it too.

## [1.0.6] - 2026-12-20

### Security

- Bumped Vite to 7.3.8 to fix the critical dev-server remote code execution advisory
  (GHSA-p4f5-76q4-ffq7).
- Overrode vulnerable transitive `css-what`, `semver`, and `minimatch` versions to clear the
  remaining moderate and low advisories; `pnpm audit` now reports no known vulnerabilities.

## [1.0.5] - 2026-12-11

### Changed

- Popup, options pages, theme editor, and the in-page edit bar adopt the warm "Playful" look:
  cream and cocoa surfaces, coral accents with amber and mint highlights, rounded display
  headings, pill controls, and softly raised cards.
- The logo mark, favicon, and extension icons switch to cocoa/cream halves with a coral dot.

### Fixed

- E2E helpers wait for the options theme grid before interacting, removing a first-render race
  that occasionally broke the press-feedback and hover design checks.

## [1.0.4] — 2026-12-01

### Fixed

- The toolbar popup no longer collapses into a one-word-per-line column. The shell keeps a
  320 px minimum width, so the browser's narrow popup measurement cannot shrink the layout
  below a usable size; the accessibility E2E suite now pins that floor.

## [1.0.3] — 2026-12-01

### Changed

- Popup, options, and the in-page edit bar now follow the Joevix Slate brand pack: slate
  neutrals, one sage accent, system typography, 4/6/10 px radii, the brand motion curve, and a
  split-circle logo mark with regenerated icons.
- Built-in theme cards drop the redundant mode subtitle, and unused locale keys are removed in
  both languages.

### Fixed

- Zod no longer runs its `new Function` JIT probe under the Trusted Types CSP, so the service
  worker console stays free of `TrustedScript` violations on every browser start.

## [1.0.2] — 2026-10-27

### Added

- Motion tokens and a design-rules document based on Emil Kowalski's design-engineering
  principles.
- `tests/e2e/design.spec.ts`: Playwright checks for transition timing, property specificity,
  press feedback, hover gating, and reduced-motion behavior.
- A primary action style for **New theme** and **Save theme**.

### Changed

- Buttons, tabs, theme cards, presets, role chips, segments, and switches now use strong
  ease-out transitions and visible press feedback.
- Hover states are scoped to fine pointers so touch devices do not show sticky hover styles.
- Reduced motion keeps color, border, and opacity transitions while removing movement and press
  scaling.
- In-page edit controls now share the same press and panel motion rules.
- Version bumped to 1.0.2.

## [1.0.1] — 2026-10-20

### Added

- Joevix favicon for the options and popup pages, with an SVG source in `public/favicon.svg`.
- 16/32/48/128 px extension icons and 16/32 px toolbar action icons.
- `pnpm icons` to regenerate the PNG set from the SVG with Playwright Chromium.

### Changed

- The manifest policy check now requires the extension and action icon entries.
- Version bumped to 1.0.1.

## [1.0.0] — 2026-10-20

First packaged release. Joevix is a local-only Manifest V3 extension for Chrome, Edge, Brave,
and Firefox; store publication is out of scope.

### Added

- Built-in light, dark, sepia, and high-contrast themes, plus a system-following mode.
- Custom theme editor with color wheel, hex/RGB/HSL entry, contrast matrix, one-click contrast
  fix, font family, size, line height, letter spacing, and alignment.
- Per-origin optional access: no host permissions at install, one origin granted at a time,
  runtime content-script registration, revocation handling, and reset.
- Bundled Genius adapter and a generic fallback that never overrides unspecified sections.
- Layout edit mode with drag and keyboard reorder, hide/show, 20-step undo/redo, and reading
  width. Reorder uses CSS `order` and never moves DOM nodes.
- JSON export/import with a 256 KB limit, schema validation, Replace/Merge choice, hostile
  input rejection, and a full data-deletion flow.
- English and Bahasa Indonesia UI following `navigator.language`, with English fallback.
- First-run welcome card, copyable diagnostics, and three keyboard shortcuts.
- Playwright end-to-end suite with axe-core WCAG A/AA audits, security regression tests, and a
  network-capture test.

### Security

- Strict extension CSP with `require-trusted-types-for 'script'` and `trusted-types 'none'`.
- Lint bans for DOM XSS sinks, dynamic code, inline style attributes, and network APIs.
- Sender validation on every UI message; no `externally_connectable`.
- Dependency audit in CI, CodeQL analysis, Dependabot updates, and a committed lockfile.
- Release archives with SHA-256 checksums and a manifest policy check for both browsers.
- Vitest upgraded to remove a critical development-only advisory in `tinypool`.

### Documentation

- Added `SECURITY.md`, `CHANGELOG.md`, and `docs/release-1.0.md`.
- Documented install, verification, rollback, permissions, diagnostics, and manual release
  checks.

### Deferred

- Layout presets (FR-24) and the spacing half of FR-25.
- Theme sync (FR-42).
- A persistent A09 diagnostic ring buffer; **Copy diagnostics** is the v1.0 path.
- Human usability sessions and a manual screen-reader pass.
- Store publication.
