import { describe, expect, it } from 'vitest';
import {
  buildLayoutCss,
  isSafeSelector,
  resolveHidden,
  resolveOrder,
} from '../../src/core/layout/sections';

describe('isSafeSelector', () => {
  it('accepts ordinary structural selectors', () => {
    expect(isSafeSelector('main [data-lyrics]')).toBe(true);
    expect(isSafeSelector('.song-info')).toBe(true);
    expect(isSafeSelector('#content > div.lyrics')).toBe(true);
    expect(isSafeSelector('main > :nth-child(2)')).toBe(true);
  });

  it('rejects form and value probing', () => {
    expect(isSafeSelector('input')).toBe(false);
    expect(isSafeSelector('input[type="password"]')).toBe(false);
    expect(isSafeSelector('textarea')).toBe(false);
    expect(isSafeSelector('[value^="a"]')).toBe(false);
    expect(isSafeSelector(':checked')).toBe(false);
    expect(isSafeSelector(':has(input)')).toBe(false);
  });

  it('rejects exfiltration channels', () => {
    expect(isSafeSelector('div { background: url(https://evil.example) }')).toBe(false);
    expect(isSafeSelector('a[href^="https"]')).toBe(false);
    expect(isSafeSelector('@import "x"')).toBe(false);
    expect(isSafeSelector('div; color: red')).toBe(false);
  });

  it('rejects empty and oversized input', () => {
    expect(isSafeSelector('')).toBe(false);
    expect(isSafeSelector('a'.repeat(400))).toBe(false);
  });
});

describe('resolveOrder', () => {
  it('keeps known keys in saved order and appends the rest', () => {
    expect(resolveOrder(['a', 'b', 'c'], ['c', 'a'])).toEqual(['c', 'a', 'b']);
  });

  it('drops unknown and duplicate keys', () => {
    expect(resolveOrder(['a', 'b'], ['b', 'ghost', 'b', 'a'])).toEqual(['b', 'a']);
  });

  it('falls back to adapter order when nothing is saved', () => {
    expect(resolveOrder(['x', 'y'], [])).toEqual(['x', 'y']);
  });
});

describe('resolveHidden', () => {
  it('intersects with order and dedupes', () => {
    expect(resolveHidden(['a', 'b'], ['b', 'b', 'ghost'])).toEqual(['b']);
  });
});

describe('buildLayoutCss', () => {
  const selectors = { lyrics: '.lyrics', related: '.related' };

  it('hides sections with display none inside the container', () => {
    const css = buildLayoutCss({
      order: ['lyrics', 'related'],
      hidden: ['related'],
      selectors,
      containerSupportsOrder: false,
      containerSelector: 'main',
    });
    expect(css).toContain(':is(main) .related { display: none !important; }');
    expect(css).not.toContain('order:');
  });

  it('applies order only when the container supports it', () => {
    const css = buildLayoutCss({
      order: ['related', 'lyrics'],
      hidden: [],
      selectors,
      containerSupportsOrder: true,
      containerSelector: 'main',
    });
    expect(css).toContain(':is(main) .related { order: 0 !important; }');
    expect(css).toContain(':is(main) .lyrics { order: 1 !important; }');
    // The container's own display must not be rewritten.
    expect(css).not.toContain('display:');
  });

  it('skips rules when the container is missing or unsafe', () => {
    const missing = buildLayoutCss({
      order: ['lyrics'],
      hidden: ['related'],
      selectors,
      containerSupportsOrder: true,
    });
    expect(missing).toBe('');
    const unsafe = buildLayoutCss({
      order: ['lyrics'],
      hidden: ['related'],
      selectors,
      containerSupportsOrder: true,
      containerSelector: 'main; body',
    });
    expect(unsafe).toBe('');
  });

  it('skips unsafe selectors instead of writing them', () => {
    const css = buildLayoutCss({
      order: ['bad'],
      hidden: ['bad'],
      selectors: { bad: 'div { color: red }' },
      containerSupportsOrder: true,
      containerSelector: 'main',
    });
    expect(css).toBe('');
  });

  it('scopes every rule when a scope is given', () => {
    const css = buildLayoutCss({
      order: ['related', 'lyrics'],
      hidden: ['related'],
      selectors,
      containerSupportsOrder: true,
      containerSelector: 'main',
      scope: 'html[data-joevix="on"]',
      contentWidthPx: 720,
    });
    const lines = css.split('\n');
    expect(lines.every((line) => line.startsWith('html[data-joevix="on"] '))).toBe(true);
    expect(css).toContain('html[data-joevix="on"] main { max-width: 720px');
    expect(css).toContain('html[data-joevix="on"] :is(main) .lyrics { order: 1 !important; }');
    expect(css).toContain(
      'html[data-joevix="on"] :is(main) .related { display: none !important; }',
    );
  });

  it('applies a reading width even when order is unsupported', () => {
    const css = buildLayoutCss({
      order: ['lyrics'],
      hidden: [],
      selectors,
      containerSupportsOrder: false,
      containerSelector: 'main',
      contentWidthPx: 600,
    });
    expect(css).toContain('main { max-width: 600px !important;');
    expect(css).not.toContain('order:');
    expect(css).not.toContain('display: flex');
  });

  it('ignores an out-of-range width', () => {
    const css = buildLayoutCss({
      order: [],
      hidden: [],
      selectors,
      containerSupportsOrder: false,
      containerSelector: 'main',
      contentWidthPx: 5000,
    });
    expect(css).toBe('');
  });
});

describe('layout presets (FR-24)', () => {
  const scoped = 'html[data-joevix="on"] ';
  const base = {
    order: [],
    hidden: [],
    selectors: { info: '.info', lyrics: '.lyrics', related: '.related' },
    containerSupportsOrder: false,
    containerSelector: 'main',
    scope: 'html[data-joevix="on"]',
  };

  it('leaves the single-column layout natural', () => {
    const css = buildLayoutCss({ ...base, layout: 'single', placeable: ['lyrics', 'related'] });
    expect(css).toBe('');
  });

  it('places direct children in two columns only on wide screens', () => {
    const css = buildLayoutCss({ ...base, layout: 'two', placeable: ['lyrics', 'related'] });
    expect(css.startsWith('@media (min-width: 760px) {\n')).toBe(true);
    expect(css.endsWith('\n}')).toBe(true);
    expect(css).toContain(
      `${scoped}main { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; align-items: start !important; }`,
    );
    expect(css).toContain(`${scoped}main > * { grid-column: 1 / -1 !important; }`);
    expect(css).toContain(`${scoped}main > :is(.lyrics) { grid-column: span 1 !important; }`);
    expect(css).toContain(`${scoped}main > :is(.related) { grid-column: span 1 !important; }`);
    expect(css).not.toContain('display: none');
  });

  it('keeps the primary section wide in focus and narrows the rest', () => {
    const css = buildLayoutCss({
      ...base,
      layout: 'focus',
      placeable: ['lyrics', 'related', 'info'],
    });
    expect(css).toContain(
      'grid-template-columns: repeat(12, minmax(0, 1fr)) !important',
    );
    expect(css).toContain(`${scoped}main > * { grid-column: 2 / 12 !important; }`);
    expect(css).not.toContain(':is(.lyrics)');
    expect(css).toContain(`${scoped}main > :is(.related) { grid-column: 4 / 10 !important; }`);
    expect(css).toContain(`${scoped}main > :is(.info) { grid-column: 4 / 10 !important; }`);
    expect(css).not.toContain('display: none');
  });

  it('never builds a preset with fewer than two safe placeable selectors', () => {
    const one = buildLayoutCss({ ...base, layout: 'two', placeable: ['lyrics'] });
    expect(one).toBe('');
    const unsafe = buildLayoutCss({
      ...base,
      layout: 'focus',
      selectors: { lyrics: '.lyrics', bad: 'div { color: red }' },
      placeable: ['lyrics', 'bad'],
    });
    expect(unsafe).toBe('');
  });

  it('keeps hidden-section rules separate from preset placement', () => {
    const css = buildLayoutCss({
      ...base,
      hidden: ['info'],
      layout: 'two',
      placeable: ['lyrics', 'related'],
    });
    expect(css).toContain(`${scoped}:is(main) .info { display: none !important; }`);
    expect(css).toContain('display: grid !important');
    // Hiding is unconditional; placement is wide-screen only.
    expect(css.indexOf('display: none')).toBeLessThan(css.indexOf('@media'));
    expect(css).not.toContain(':is(main) > :is(.info)');
  });

  it('applies reading width separately from a preset', () => {
    const css = buildLayoutCss({
      ...base,
      layout: 'two',
      placeable: ['lyrics', 'related'],
      contentWidthPx: 600,
    });
    expect(css).toContain(`${scoped}main { max-width: 600px !important;`);
    expect(css).toContain(`${scoped}main { display: grid !important;`);
  });
});

describe('spacing density (FR-25)', () => {
  const scoped = 'html[data-joevix="on"] ';
  const base = {
    order: [],
    hidden: [],
    selectors: { lyrics: '.lyrics', related: '.related' },
    containerSupportsOrder: false,
    containerSelector: 'main',
    scope: 'html[data-joevix="on"]',
  };

  it('leaves cozy and unset density to the page', () => {
    expect(buildLayoutCss({ ...base, density: 'cozy' })).toBe('');
    expect(buildLayoutCss(base)).toBe('');
  });

  it('tightens row gap and vertical padding for compact', () => {
    const css = buildLayoutCss({ ...base, density: 'compact' });
    expect(css).toContain(`${scoped}main { row-gap: 4px !important; }`);
    expect(css).toContain(`${scoped}main > * { padding-block: 4px !important; }`);
    expect(css).not.toContain('display: none');
  });

  it('opens row gap and vertical padding for roomy', () => {
    const css = buildLayoutCss({ ...base, density: 'roomy' });
    expect(css).toContain(`${scoped}main { row-gap: 16px !important; }`);
    expect(css).toContain(`${scoped}main > * { padding-block: 12px !important; }`);
  });

  it('stays separate from width, order, and presets', () => {
    const css = buildLayoutCss({
      ...base,
      density: 'compact',
      layout: 'two',
      placeable: ['lyrics', 'related'],
      contentWidthPx: 600,
    });
    expect(css).toContain(`${scoped}main { max-width: 600px !important;`);
    expect(css).toContain(`${scoped}main { row-gap: 4px !important; }`);
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
  });
});
