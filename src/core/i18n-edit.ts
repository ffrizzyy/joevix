import { editEn, type EditMessageKey } from '../locales/edit/en';
import { editId } from '../locales/edit/id';
import { currentLocale, type Locale } from './locale';

export type { EditMessageKey };

const catalogs: Record<Locale, Record<EditMessageKey, string>> = { en: editEn, id: editId };

export function t(key: EditMessageKey): string {
  return catalogs[currentLocale()][key];
}
