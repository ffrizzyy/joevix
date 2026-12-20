import { describe, expect, it } from 'vitest';
import { isApplyPayload } from '../../src/core/apply-payload';
import { createSiteConfig } from '../../src/core/model';
import type { ApplyPayload } from '../../src/core/messaging';
import { BUILTIN_THEMES } from '../../src/core/theme/builtins';

const theme = BUILTIN_THEMES[0]!;
const config = createSiteConfig('example.com');
const adapter = {
  id: 'genius',
  schemaVersion: 1,
  match: ['https://genius.com/*'],
  container: 'main',
  sections: [{ key: 'lyrics', label: 'Lyrics', selector: '.lyrics', defaultHidden: false }],
};

function payload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { config, theme, system: null, adapter, layout: 'single', ...overrides };
}

describe('isApplyPayload', () => {
  it('accepts a complete payload', () => {
    const valid: ApplyPayload = { config, theme, system: null, adapter, layout: 'single' };
    expect(isApplyPayload(valid)).toBe(true);
    expect(isApplyPayload(payload({ adapter: null }))).toBe(true);
    expect(isApplyPayload(payload({ adapter: undefined }))).toBe(true);
    expect(isApplyPayload(payload({ theme: null, system: { light: theme, dark: theme } }))).toBe(
      true,
    );
    expect(isApplyPayload(payload({ layout: 'two' }))).toBe(true);
    expect(isApplyPayload(payload({ layout: 'focus' }))).toBe(true);
    for (const density of ['compact', 'cozy', 'roomy']) {
      expect(isApplyPayload(payload({ config: { ...config, density } }))).toBe(true);
    }
    expect(isApplyPayload(payload({ config: { ...config, density: 'tight' } }))).toBe(false);
  });

  it('requires a known layout preset', () => {
    expect(isApplyPayload(payload({ layout: undefined }))).toBe(false);
    expect(isApplyPayload(payload({ layout: null }))).toBe(false);
    expect(isApplyPayload(payload({ layout: 'wide' }))).toBe(false);
    expect(isApplyPayload(payload({ config: { ...config, layout: 'grid' } }))).toBe(false);
    expect(isApplyPayload(payload({ config: { ...config, layout: null } }))).toBe(true);
  });

  it('requires a theme or a full system pair', () => {
    expect(isApplyPayload(payload({ theme: null, system: null }))).toBe(false);
    expect(isApplyPayload(payload({ system: { light: theme, dark: null } }))).toBe(false);
    expect(isApplyPayload(payload({ theme: null }))).toBe(false);
  });

  it('rejects malformed themes before they reach CSS', () => {
    const badColor = { ...theme, colors: { ...theme.colors, text: 'url(https://evil.example)' } };
    const badFont = { ...theme, font: { ...theme.font, sizePx: 999 } };
    expect(isApplyPayload(payload({ theme: badColor }))).toBe(false);
    expect(isApplyPayload(payload({ theme: badFont }))).toBe(false);
    expect(isApplyPayload(payload({ theme: { ...theme, mode: 'neon' } }))).toBe(false);
    expect(isApplyPayload(payload({ theme: 'builtin:light' }))).toBe(false);
  });

  it('rejects malformed configs and adapters', () => {
    expect(isApplyPayload(payload({ config: { ...config, order: ['ok', 7] } }))).toBe(false);
    expect(
      isApplyPayload(
        payload({ config: { ...config, order: Array.from({ length: 101 }, (_, i) => `s${i}`) } }),
      ),
    ).toBe(false);
    expect(isApplyPayload(payload({ adapter: { ...adapter, sections: 'nope' } }))).toBe(false);
    expect(isApplyPayload(payload({ adapter: { ...adapter, sections: [{ key: 1 }] } }))).toBe(
      false,
    );
  });

  it('rejects non-objects', () => {
    for (const value of [null, undefined, 1, 'apply', []]) {
      expect(isApplyPayload(value)).toBe(false);
    }
  });
});
