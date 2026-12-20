import type { Theme } from './model';
import type { ApplyPayload } from './messaging';

const HEX = /^#[0-9a-f]{6}$/i;
const MODES = ['light', 'dark', 'sepia', 'contrast', 'custom'];
const FAMILIES = ['system', 'serif', 'mono'];
const ALIGNS = ['start', 'center'];
const LAYOUTS = ['single', 'two', 'focus'];
const DENSITIES = ['compact', 'cozy', 'roomy'];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function oneOf(value: unknown, options: readonly string[]): boolean {
  return typeof value === 'string' && options.includes(value);
}

function numberIn(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isTheme(value: unknown): value is Theme {
  if (!isRecord(value) || !isRecord(value.colors) || !isRecord(value.font)) return false;
  const colors = value.colors;
  const font = value.font;
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    oneOf(value.mode, MODES) &&
    ['background', 'surface', 'text', 'muted', 'accent', 'border'].every(
      (role) => typeof colors[role] === 'string' && HEX.test(colors[role] as string),
    ) &&
    oneOf(font.family, FAMILIES) &&
    numberIn(font.sizePx, 12, 40) &&
    numberIn(font.lineHeight, 1.2, 2.2) &&
    numberIn(font.letterSpacingEm, -0.02, 0.1) &&
    oneOf(font.align, ALIGNS)
  );
}

function isConfig(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.enabled === 'boolean' &&
    typeof value.siteId === 'string' &&
    Array.isArray(value.order) &&
    value.order.length <= 100 &&
    value.order.every((key) => typeof key === 'string') &&
    Array.isArray(value.hidden) &&
    value.hidden.length <= 100 &&
    value.hidden.every((key) => typeof key === 'string') &&
    (value.layout === undefined || value.layout === null || oneOf(value.layout, LAYOUTS)) &&
    oneOf(value.density, DENSITIES) &&
    numberIn(value.contentWidthPx, 0, 10000)
  );
}

function isAdapter(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.container === 'string' &&
    Array.isArray(value.sections) &&
    value.sections.length <= 100 &&
    value.sections.every(
      (section) =>
        isRecord(section) &&
        typeof section.key === 'string' &&
        typeof section.label === 'string' &&
        typeof section.selector === 'string' &&
        (section.defaultHidden === undefined || typeof section.defaultHidden === 'boolean'),
    )
  );
}

/**
 * Defense-in-depth for messages crossing into the page. The service worker is
 * the only sender, but a malformed payload must not reach the DOM or stylesheet.
 */
export function isApplyPayload(value: unknown): value is ApplyPayload {
  if (!isRecord(value)) return false;
  const { config, theme, system, adapter } = value;
  const themeOk = theme === null || isTheme(theme);
  const systemOk =
    system === null || (isRecord(system) && isTheme(system.light) && isTheme(system.dark));
  const adapterOk = adapter === null || adapter === undefined || isAdapter(adapter);
  const layoutOk = oneOf(value.layout, LAYOUTS);
  return (
    isConfig(config) &&
    themeOk &&
    systemOk &&
    adapterOk &&
    layoutOk &&
    (theme !== null || system !== null)
  );
}
