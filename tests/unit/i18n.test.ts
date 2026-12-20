import { describe, expect, it } from 'vitest';
import { localeFor } from '../../src/core/i18n';
import { en } from '../../src/locales/en';
import { id } from '../../src/locales/id';
import { bgEn } from '../../src/locales/bg/en';
import { bgId } from '../../src/locales/bg/id';
import { t as tBg } from '../../src/core/i18n-bg';

describe('locales (NFR-09)', () => {
  it('ships every English key in Indonesian', () => {
    expect(Object.keys(id).sort()).toEqual(Object.keys(en).sort());
  });

  it('has no empty strings', () => {
    for (const [key, value] of Object.entries(id)) {
      expect(value.trim(), key).not.toBe('');
    }
  });

  it('mirrors the service-worker subset from the full catalogs', () => {
    expect(Object.keys(bgId).sort()).toEqual(Object.keys(bgEn).sort());
    for (const key of Object.keys(bgEn) as Array<keyof typeof bgEn>) {
      expect(bgEn[key], key).toBe(en[key]);
      expect(bgId[key], key).toBe(id[key]);
    }
    expect(typeof tBg('errorGeneric')).toBe('string');
  });

  it('maps browser languages to a supported catalog', () => {
    expect(localeFor('id')).toBe('id');
    expect(localeFor('id-ID')).toBe('id');
    expect(localeFor('ID_id')).toBe('id');
    expect(localeFor('en-US')).toBe('en');
    expect(localeFor('de-DE')).toBe('en');
    expect(localeFor(undefined)).toBe('en');
    expect(localeFor('')).toBe('en');
  });
});
