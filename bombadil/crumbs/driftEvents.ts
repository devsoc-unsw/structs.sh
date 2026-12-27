// Action-to-event extraction for `linked-list-index-drift` (3c.1): derives
// independent DriftWatch events from the executed Bombadil action and the
// previous frame's boxes/draft inputs (never from the post-action DOM list).
// Registers no Bombadil extractor.
import type { Action } from '@antithesishq/bombadil/browser';
import { clickedBox } from './crumbsClicks.ts';
import { draftOpOf, simulateDrift, validateQueue } from './driftChecks.ts';
import type { SeenDriftPage } from './driftPage.ts';
import { DRIFT_GOAL, DRIFT_START, DRIFT_TARGET } from './driftPlan.ts';
import type { DriftWatch, DriftWatchEvent } from './driftWatch.ts';
import { keyCodeOf } from './focusReader.ts';
import { KEYS } from './keyEvents.ts';
import type { Box } from './swapChecks.ts';

export type DriftFocus = 'value' | 'index' | 'other';

export function focusedOf(doc: Document): DriftFocus {
  const el = doc.activeElement;
  if (!(el instanceof HTMLInputElement)) return 'other';
  const label = el.getAttribute('aria-label');
  return label === 'Value' ? 'value' : label === 'Index' ? 'index' : 'other';
}

const hit = (action: Action | null, box: Box | null | undefined): boolean => box != null && clickedBox(action, [box]) !== null;

function clickedRemoveIndex(action: Action | null, boxes: (Box | null)[]): number | null {
  for (let i = 0; i < boxes.length; i += 1) {
    if (hit(action, boxes[i])) return i;
  }
  return null;
}

/** Derives the independent DriftWatch event from `action` and the state before it. */
export function executedEventOf(
  watch: DriftWatch,
  action: Action | null,
  prevSeen: SeenDriftPage | null,
  prevFocused: DriftFocus,
): DriftWatchEvent | null {
  if (prevSeen === null || action === null) return null;
  const { boxes, editor } = prevSeen;
  if (watch.status === 'ready') {
    const enterAdd = keyCodeOf(action) === KEYS.enter && (prevFocused === 'value' || prevFocused === 'index');
    if (hit(action, boxes.addBtn) || enterAdd) {
      const q = validateQueue(DRIFT_START.length, watch.ops);
      if (q.status === 'valid') {
        const d = draftOpOf(editor.kind, editor.valueInput, editor.indexInput, q.endLength);
        if (d.ok) return { type: 'add', op: d.op };
      }
      return null;
    }
    const rem = clickedRemoveIndex(action, boxes.removeBtns);
    if (rem !== null) return { type: 'remove', index: rem };
    if (hit(action, boxes.clearBtn) && watch.ops.length > 0) return { type: 'clear' };
    if (hit(action, boxes.run) && watch.ops.length > 0 && validateQueue(DRIFT_START.length, watch.ops).status === 'valid') {
      return { type: 'run', sim: simulateDrift(DRIFT_START, DRIFT_TARGET, DRIFT_GOAL, watch.ops) };
    }
  } else if (watch.status === 'running' && hit(action, boxes.skip)) {
    return { type: 'skip' };
  }
  return null;
}

/** Checks that try chips and Tries left stay within 0..3 and never increase within an arrival. */
export function triesErrorOf(
  chips: readonly string[],
  triesLeft: string,
  prevLeft: number | null,
): { error: string | null; nextLeft: number | null } {
  const held = chips.filter((c) => c !== '–').length;
  if (held > 3) return { error: `${held} chips hold a try`, nextLeft: prevLeft };
  if (!/^[0-3]$/.test(triesLeft)) return { error: `Tries left is ${JSON.stringify(triesLeft)}`, nextLeft: prevLeft };
  const left = Number(triesLeft);
  if (prevLeft !== null && left > prevLeft) return { error: `Tries left went up from ${prevLeft} to ${left}`, nextLeft: left };
  return { error: null, nextLeft: left };
}

/** Whether a required game control is unreachable in the current DriftWatch state. */
export function isControlBlocked(watch: DriftWatch, seen: SeenDriftPage | null): boolean {
  if (seen === null) return false;
  if (watch.status === 'ready') {
    return seen.spots.removeBtns.some((b) => b === null) || (seen.spots.speed?.target ?? null) === null;
  }
  return watch.status === 'running' ? seen.spots.skip === null : false;
}
