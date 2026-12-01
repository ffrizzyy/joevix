/** Shared caps. Kept free of runtime schema imports so UI code can use them. */
export const LIMITS = {
  themes: 100,
  sites: 500,
  importBytes: 256 * 1024,
  totalSerializedBytes: 200 * 1024,
  themeNameChars: 40,
  sections: 100,
  orderEntries: 100,
} as const;
