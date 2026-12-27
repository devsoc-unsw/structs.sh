// Text left selected on a page, as a mouse drag across it may leave it. On
// Linux, and on macOS after a short hold, a press on selected text starts a
// native drag, in an svg also a press on the background when the nearest text
// is selected: the page gets a pointercancel and no more pointer events until
// it ends, so a drag, click or menu does nothing (3a.6, B62). The specs that
// drag drop a selection before they go on. It registers no extractor.
import { registerCustomAction } from '@antithesishq/bombadil/browser';

/** Whether some text of the page is selected. */
export const textSelected = (win: Window): boolean => win.getSelection()?.type === 'Range';

/** Whether some of an element's text is selected, also as part of a longer selection. A selection inside a text field is not one. */
export function textSelectedIn(win: Window, el: Element): boolean {
  const selection = win.getSelection();
  if (selection === null || selection.isCollapsed) return false;
  return Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i)).some((range) => range.intersectsNode(el));
}

/** Clears the page's text selection. */
export const dropSelection = registerCustomAction('dropSelection', async (_doc: Document, win: Window) => {
  win.getSelection()?.removeAllRanges();
});
