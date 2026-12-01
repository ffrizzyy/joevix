/** Strings for the in-page edit bar, kept separate so the content script does not bundle the full UI catalog. */
export const editEn = {
  editTitle: 'Layout',
  editDone: 'Done',
  editUndo: 'Undo',
  editRedo: 'Redo',
  editReset: 'Reset',
  editSections: 'Sections',
  editHint: 'Drag a section, or use the arrow buttons.',
  editMoveUp: 'Move up',
  editMoveDown: 'Move down',
  editHide: 'Hide',
  editShow: 'Show',
  editWidth: 'Content width',
  editCannotMove: 'This section cannot be moved on this page.',
  editNotFound: 'Not found on this page',
  editFailed: 'Could not save the layout. Nothing was changed.',
  editSaving: 'Saving…',
  editMoved: 'Section moved to position',
  editHidden: 'Section hidden',
  editShown: 'Section shown',
} as const;

export type EditMessageKey = keyof typeof editEn;
