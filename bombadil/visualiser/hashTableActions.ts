// Guided Bombadil actions for the hash table visualiser: the shell's own
// actions, plus now and then running the selected operation on a key that
// hits the table (a key it holds, one that collides with it, or one that
// wraps from the last bucket), and visiting the share link for the table as
// drawn, so share links round-trip. An open popup takes priority so it never
// strands the run.
import {
  actions,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { popupOpen, visitSharePath, visualiserActions } from './actions.ts';
import {
  labelOf,
  operationInputs,
  operationsCell,
  playbackCell,
  routeCell,
  SELECTORS,
} from './extractors.ts';
import { encodeHashShareSegment, HASH_TABLE_CAPACITY } from './hashTableChecks.ts';
import { hashTableCell } from './hashTableExtractor.ts';
import { classifyVisualiserInputKind } from './parsers.ts';
import { isSettledPlayback } from './playbackChecks.ts';
import { buildSharePath } from './shellChecks.ts';

/** The operations form only accepts keys from 0 to 99. */
const MIN_KEY = 0;
const MAX_KEY = 99;
/** Keys whose home is the last bucket, so probing them can wrap to bucket 0. */
const WRAPPING_KEYS = [10, 21, 32];

/** Fills the key input with `key` and submits the selected operation. */
const runHashKey = registerCustomAction(
  'runHashKey',
  async (doc: Document, win: Window, key: number) => {
    const section = doc.querySelector(SELECTORS.operations);
    if (!section) return;
    const input = operationInputs(section).find((candidate) => {
      const kind = classifyVisualiserInputKind(
        candidate.getAttribute('inputmode'),
        labelOf(doc, candidate),
      );
      return !candidate.disabled && kind === 'value';
    });
    if (!input) return;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setValue) return;
    setValue.call(input, String(key));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    // Let React commit the controlled input value before submitting the form.
    await new Promise<void>((resolve) =>
      win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve())),
    );
    input.form?.requestSubmit();
  },
);

/** Running the selected operation on held, colliding and wrapping keys. */
const targetedHashKeyActions = actions(() => {
  if (popupOpen()) return [];
  const ops = operationsCell.current;
  if (ops.kind !== 'present' || !ops.inputs.some((input) => input.kind === 'value')) return [];
  const table = hashTableCell.current;
  if (table.kind !== 'drawn') return [];
  const keys = new Set<number>();
  const add = (key: number) => {
    if (Number.isInteger(key) && key >= MIN_KEY && key <= MAX_KEY) keys.add(key);
  };
  for (const { slot } of table.buckets) {
    if (slot.kind !== 'occupied') continue;
    add(slot.key);
    add(slot.key + HASH_TABLE_CAPACITY);
    add(slot.key - HASH_TABLE_CAPACITY);
  }
  WRAPPING_KEYS.forEach(add);
  return Array.from(keys, (key) => runHashKey(key));
});

/** Visiting the share link for the settled table as drawn, when the route differs. */
const roundTripShareLinkActions = actions(() => {
  if (popupOpen() || !isSettledPlayback(playbackCell.current)) return [];
  const table = hashTableCell.current;
  const route = routeCell.current;
  if (table.kind !== 'drawn') return [];
  if (route.kind !== 'visualiser' || route.topic !== 'hash-tables') return [];
  const segment = encodeHashShareSegment(table.buckets.map((bucket) => bucket.slot));
  if (segment === null || segment === route.dataSegment) return [];
  return [visitSharePath(buildSharePath('hash-tables', segment))];
});

/** Mostly the shell's own actions, now and then aiming keys at the table or its share link. */
const shellAndHashActions = weighted([
  [5, visualiserActions],
  [2, targetedHashKeyActions],
  [1, roundTripShareLinkActions],
]);

/** The hash table action generator: popups first, then the shell's and table's actions. */
export const hashTableActions: ActionGenerator<ActionTemplate> = actions(() => {
  if (popupOpen()) return visualiserActions.generate();
  return shellAndHashActions.generate();
});
