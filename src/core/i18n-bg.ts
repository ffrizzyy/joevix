import { bgEn, type BgMessageKey } from '../locales/bg/en';
import { bgId } from '../locales/bg/id';
import { currentLocale, type Locale } from './locale';

export type { BgMessageKey };

const catalogs: Record<Locale, Record<BgMessageKey, string>> = { en: bgEn, id: bgId };

/** Service-worker message lookup without pulling the full UI catalog into the bundle. */
export function t(key: BgMessageKey): string {
  return catalogs[currentLocale()][key];
}
