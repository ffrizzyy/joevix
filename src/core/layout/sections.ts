import type { Density, LayoutPreset } from '../model';

const FORBIDDEN_SELECTOR_TOKENS = [
  ':has(',
  'attr(',
  'url(',
  '@',
  '{',
  '}',
  ';',
  '<',
  ':checked',
  ':target',
  'password',
  'input',
  'textarea',
  '[value',
];

/**
 * Adapters are bundled and reviewed, but a selector still reaches the page.
 * This conservative allowlist keeps out CSS exfiltration and form probing
 * (spec 8.3). It is intentionally stricter than CSS itself.
 */
export function isSafeSelector(selector: string): boolean {
  if (!selector || selector.length > 300) return false;
  if (!/^[\w\s.#:+~*\[\]="'()_,>\-]+$/.test(selector)) return false;
  const lower = selector.toLowerCase();
  return !FORBIDDEN_SELECTOR_TOKENS.some((token) => lower.includes(token));
}

/** Removes unknown keys and duplicates, then appends missing adapter keys. */
export function resolveOrder(
  availableKeys: readonly string[],
  savedOrder: readonly string[],
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const key of savedOrder) {
    if (availableKeys.includes(key) && !seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
  }
  for (const key of availableKeys) {
    if (!seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
  }
  return result;
}

export function resolveHidden(order: readonly string[], hidden: readonly string[]): string[] {
  const allowed = new Set(order);
  return [...new Set(hidden)].filter((key) => allowed.has(key));
}

export type LayoutInput = {
  order: readonly string[];
  hidden: readonly string[];
  selectors: Readonly<Record<string, string>>;
  /** CSS order only works when the container lays its children out in a flex/grid format. */
  containerSupportsOrder: boolean;
  containerSelector?: string;
  /** Prefix every rule with this scope, e.g. `html[data-joevix="on"]`. */
  scope?: string;
  /** Per-site reading width (FR-25); ignored when the container is unsafe or absent. */
  contentWidthPx?: number;
  /** FR-24 layout preset; single is the natural page layout. */
  layout?: LayoutPreset;
  /** Keys the preset can place: one direct child each, ordered with the primary first. */
  placeable?: readonly string[];
  /** FR-25 spacing density; cozy keeps the page's natural spacing. */
  density?: Density;
};

const WIDTH_MIN = 480;
const WIDTH_MAX = 1200;

/**
 * Layout is CSS only (ADR-6). Anything unsupported is skipped rather than
 * approximated with DOM moves.
 */
export function buildLayoutCss(input: LayoutInput): string {
  const scope = input.scope ? `${input.scope} ` : '';
  const blocks: string[] = [];
  const container =
    input.containerSelector && isSafeSelector(input.containerSelector)
      ? input.containerSelector
      : null;
  // Section selectors are relative to the container; without one they could
  // match unrelated elements elsewhere on the page.
  if (!container) return '';
  const inside = (selector: string): string => `:is(${container}) ${selector}`;

  // Never restyle the container itself: `order` already works in any flex or
  // grid parent, and turning a block into flex can break a site's layout.
  if (input.contentWidthPx !== undefined) {
    const width = Math.round(input.contentWidthPx);
    if (Number.isFinite(width) && width >= WIDTH_MIN && width <= WIDTH_MAX) {
      blocks.push(
        `${container} { max-width: ${width}px !important; margin-left: auto !important; margin-right: auto !important; }`,
      );
    }
  }

  // FR-25: spacing density is vertical only. Cozy leaves the page untouched;
  // compact and roomy adjust the container's row gap and direct-child padding
  // without changing width, order, or visibility.
  if (input.density && input.density !== 'cozy') {
    const spacing = input.density === 'compact' ? { gap: 4, pad: 4 } : { gap: 16, pad: 12 };
    blocks.push(`${container} { row-gap: ${spacing.gap}px !important; }`);
    blocks.push(`${container} > * { padding-block: ${spacing.pad}px !important; }`);
  }

  input.order.forEach((key, index) => {
    if (!input.containerSupportsOrder) return;
    const selector = input.selectors[key];
    if (!selector || !isSafeSelector(selector)) return;
    if (input.hidden.includes(key)) return;
    blocks.push(`${inside(selector)} { order: ${index} !important; }`);
  });

  for (const key of input.hidden) {
    const selector = input.selectors[key];
    if (!selector || !isSafeSelector(selector)) continue;
    blocks.push(`${inside(selector)} { display: none !important; }`);
  }

  // FR-24: presets only place declared direct-child sections in a grid. Any
  // other child gets a full-span/middle track from the base rule and stays
  // visible; nothing is ever hidden to make a preset fit. Narrow screens keep
  // the natural single-column flow instead of squeezing two tracks.
  const preset: string[] = [];
  const placed = (input.placeable ?? []).filter((key) =>
    isSafeSelector(input.selectors[key] ?? ''),
  );
  if ((input.layout === 'two' || input.layout === 'focus') && placed.length >= 2) {
    if (input.layout === 'two') {
      preset.push(
        `${container} { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; align-items: start !important; }`,
        `${container} > * { grid-column: 1 / -1 !important; }`,
      );
      for (const key of placed) {
        preset.push(
          `${container} > :is(${input.selectors[key]}) { grid-column: span 1 !important; }`,
        );
      }
    } else {
      preset.push(
        `${container} { display: grid !important; grid-template-columns: repeat(12, minmax(0, 1fr)) !important; align-items: start !important; }`,
        `${container} > * { grid-column: 2 / 12 !important; }`,
      );
      // The first placeable section is the widest; the rest sit in a narrower
      // centered column. Both remain visible and readable.
      for (const key of placed.slice(1)) {
        preset.push(`${container} > :is(${input.selectors[key]}) { grid-column: 4 / 10 !important; }`);
      }
    }
  }

  const scoped = blocks.map((block) => `${scope}${block}`);
  if (preset.length > 0) {
    scoped.push(
      `@media (min-width: 760px) {\n${preset.map((block) => `${scope}${block}`).join('\n')}\n}`,
    );
  }
  return scoped.join('\n');
}
