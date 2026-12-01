import { en, type MessageKey } from '../locales/en';
import { id } from '../locales/id';
import { currentLocale, localeFor, type Locale } from './locale';

export type { MessageKey, Locale };
export { currentLocale, localeFor };

const catalogs: Record<Locale, Record<MessageKey, string>> = { en, id };

export function t(key: MessageKey): string {
  return catalogs[currentLocale()][key];
}
