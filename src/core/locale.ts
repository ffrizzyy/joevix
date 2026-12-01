export type Locale = 'en' | 'id';

export function localeFor(language: string | null | undefined): Locale {
  const base = language?.toLowerCase().split(/[-_]/)[0];
  return base === 'id' ? 'id' : 'en';
}

function detectLanguage(): string | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.language;
}

const current: Locale = localeFor(detectLanguage());

export function currentLocale(): Locale {
  return current;
}
