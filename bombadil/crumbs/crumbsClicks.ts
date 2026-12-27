// What happened on /crumbs since the state before, shared by the extractors from 3a.2 on:
// how a document arrived, and which box of the state before a click landed in. It registers no extractor.
import type { Action } from '@antithesishq/bombadil/browser';
import { clickPointOf } from '../shared/actionOf.ts';
import type { Box } from './swapChecks.ts';

/** The tab's sessionStorage, or null when the browser refuses it. */
export function storage(win: Window): Storage | null {
  try {
    return win.sessionStorage;
  } catch {
    return null;
  }
}

/** How a document arrived on /crumbs, for the trace. A reload says whether a slot was picked before it. */
export function arrivalWord(action: Action | null, pickedBefore: boolean): string {
  if (action === 'Reload') return pickedBefore ? 'arrive:reloadPicked' : 'arrive:reload';
  if (action === 'Back' || action === 'Forward') return `arrive:${action.toLowerCase()}`;
  return action !== null && typeof action === 'object' && 'Click' in action ? 'arrive:link' : 'arrive:load';
}

/** The index of the first box that holds the last click's point, or null when it was no click or hit none. */
export function clickedBox(action: Action | null, boxes: readonly Box[]): number | null {
  const point = clickPointOf(action);
  if (point === null) return null;
  const index = boxes.findIndex((box) => point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom);
  return index < 0 ? null : index;
}
