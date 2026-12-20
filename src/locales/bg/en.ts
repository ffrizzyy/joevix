/** The subset of UI messages the service worker can return. Keeps the full catalog out of that bundle. */
export const bgEn = {
  cannotEditNow: 'This page cannot be edited right now.',
  cannotSavePage: 'This page cannot be saved.',
  enableFirst: 'Turn Joevix on for this site first.',
  errorGeneric: 'Something went wrong. Nothing was changed.',
  importInvalidBackup: 'This file is not a valid Joevix backup. Nothing was changed.',
  importInvalidJson: 'This file is not valid JSON.',
  importNewerVersion: 'This backup was made by a newer version of Joevix. Update Joevix first.',
  importTooLarge: 'This file is larger than 256 KB.',
  importTooManySites: 'A backup can hold at most 500 sites.',
  loadSettingsFailed: 'Could not load settings.',
  malformedCommand: 'Malformed command.',
  needsAccess: 'Joevix needs access to this site to change how it looks.',
  noAdapter: 'This page has no layout adapter.',
  notAPage: 'Not a page.',
  openPageFirst: 'Open a page first.',
  pageCannotBeThemed: 'This page cannot be themed.',
  pageChanged: 'The page changed. Reopen Joevix on the page you want to change.',
  storageFull:
    'Your browser storage is full. Export a backup, then delete a theme you no longer use.',
  themeNoLongerExists: 'That theme no longer exists.',
  unknownCommand: 'Unknown command.',
} as const;

export type BgMessageKey = keyof typeof bgEn;
