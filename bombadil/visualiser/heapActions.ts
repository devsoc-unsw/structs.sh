// Guided Bombadil actions for the heap visualiser: the shell's own actions,
// plus flipping the Heap order picker, running targeted Insert keys and Pop,
// skipping mid-run animations to completion so settled outcomes are exercised
// thoroughly, and visiting heap share links (including round-tripping the
// drawn heap). An open popup or menu takes priority so it never strands the run.
import {
  actions,
  extract,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { popupOpen, visitSharePath, visualiserActions } from './actions.ts';
import { clickTarget, type ClickTarget } from './clickTarget.ts';
import {
  labelOf,
  operationInputs,
  operationsCell,
  playbackCell,
  routeCell,
  SELECTORS,
} from './extractors.ts';
import { readDrawnHeapKeys } from './heapChecks.ts';
import { HEAP_ORDER_PICKER, heapCell, heapOrderCell } from './heapExtractor.ts';
import { encodeHeapShareSegment } from './heapShareChecks.ts';
import { classifyVisualiserInputKind } from './parsers.ts';
import { collapsedMenuOpen } from './phoneActions.ts';
import { isSettledPlayback } from './playbackChecks.ts';
import { buildSharePath } from './shellChecks.ts';

/** The operations form only accepts keys from 0 to 99. */
const MIN_KEY = 0;
const MAX_KEY = 99;

/** Valid, unordered, full and malformed heap share segments. */
const HEAP_SHARE_SEGMENTS = [
  'max',
  'min',
  'max-503040102035',
  'min-102030405060',
  'min-503040102035',
  'max-999897969594939291908988878685',
  'min-101112131415161718192021222324',
  'max-abc',
  'min-1',
];

/** Fills the key input with `key` and submits the selected operation. */
const runHeapKey = registerCustomAction(
  'runHeapKey',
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

/** Selects Pop in Operations and submits it, so Pop completes on both desktop and phone. */
const runHeapPop = registerCustomAction('runHeapPop', async (doc: Document, win: Window) => {
  const section = doc.querySelector(SELECTORS.operations);
  if (!section) return;
  const popRadio = Array.from(section.querySelectorAll<HTMLElement>('[role="radio"]')).find(
    (radio) => (radio.textContent ?? '').trim().toLowerCase() === 'pop',
  );
  if (!popRadio) return;
  if (popRadio.getAttribute('aria-checked') !== 'true') {
    popRadio.click();
    await new Promise<void>((resolve) =>
      win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve())),
    );
  }
  section.querySelector<HTMLFormElement>('form')?.requestSubmit();
});

type HeapControlTargets = {
  uncheckedOrder: ClickTarget[];
  skipToEnd: ClickTarget[];
};

function buttonLabel(doc: Document, button: Element): string {
  const direct = button.getAttribute('aria-label')?.trim();
  if (direct) return direct;
  const ids = (button.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
  const labelled = ids
    .map((id) => (doc.getElementById(id)?.textContent ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return labelled || (button.textContent ?? '').trim();
}

/** The unchecked Heap order option and the Skip to the end transport button. */
const heapControlTargets = extract((state): HeapControlTargets => {
  const doc = state.document;
  const uncheckedOrder = Array.from(
    doc.querySelectorAll(`${HEAP_ORDER_PICKER} [role="radio"]`),
  ).flatMap((option) => {
    if (option.getAttribute('aria-checked') === 'true') return [];
    const target = clickTarget(doc, state.window, option);
    return target ? [target] : [];
  });
  // IconTooltip (`type="label"`) wires the accessible name via `aria-labelledby`.
  const skipBtn =
    Array.from(doc.querySelectorAll(`${SELECTORS.playback} button`)).find(
      (btn) => buttonLabel(doc, btn) === 'Skip to the end',
    ) ?? null;
  const skipTarget = skipBtn ? clickTarget(doc, state.window, skipBtn) : null;
  return {
    uncheckedOrder,
    skipToEnd: skipTarget ? [skipTarget] : [],
  };
});

/** Switching between Max-heap and Min-heap. */
const variantPickerActions = actions(() =>
  heapControlTargets.current.uncheckedOrder.map(
    ({ fingerprint, point }): ActionTemplate => ({ Click: { fingerprint, point } }),
  ),
);

/** Finishing an active or paused run so settled invariants and outcomes run frequently. */
const skipToEndActions = actions(() => {
  const pb = playbackCell.current;
  if (pb.kind !== 'present' || (pb.status !== 'playing' && pb.status !== 'paused')) return [];
  return heapControlTargets.current.skipToEnd.map(
    ({ fingerprint, point }): ActionTemplate => ({ Click: { fingerprint, point } }),
  );
});

/** Inserting boundary keys, keys either side of the root, the root and the last key. */
const targetedHeapKeyActions = actions(() => {
  const ops = operationsCell.current;
  if (ops.kind !== 'present' || !ops.inputs.some((input) => input.kind === 'value')) return [];
  const keys = new Set<number>();
  const add = (key: number) => keys.add(Math.min(MAX_KEY, Math.max(MIN_KEY, key)));
  add(MIN_KEY);
  add(MAX_KEY);
  const drawn = readDrawnHeapKeys(heapCell.current) ?? [];
  if (drawn.length > 0) {
    const root = drawn[0];
    add(root);
    add(root + 1);
    add(root - 1);
    add(drawn[drawn.length - 1]);
  }
  return Array.from(keys, (key) => runHeapKey(key));
});

/** Selecting and running Pop when Operations is mounted. */
const guidedPopActions = actions(() => {
  const ops = operationsCell.current;
  if (ops.kind !== 'present' || ops.operationCount < 1) return [];
  return [runHeapPop()];
});

/** Visiting other heap share links, and the one for the settled heap as drawn. */
const heapShareLinkActions = actions(() => {
  const route = routeCell.current;
  if (route.kind !== 'visualiser' || route.topic !== 'heaps') return [];
  const segments = new Set(HEAP_SHARE_SEGMENTS);
  const picker = heapOrderCell.current;
  const drawn = readDrawnHeapKeys(heapCell.current);
  if (isSettledPlayback(playbackCell.current) && picker.kind === 'present' && drawn !== null) {
    const order = picker.checkedOrders[0];
    const own = order === undefined ? null : encodeHeapShareSegment(order, drawn);
    if (own !== null) segments.add(own);
  }
  segments.delete(route.dataSegment ?? '');
  return Array.from(segments, (segment) => visitSharePath(buildSharePath('heaps', segment)));
});

/** Mostly the shell's own actions, plus finishing runs, targeted Insert/Pop, switches and share links. */
const shellAndHeapActions = weighted([
  [5, visualiserActions],
  [3, skipToEndActions],
  [2, targetedHeapKeyActions],
  [1, guidedPopActions],
  [1, variantPickerActions],
  [1, heapShareLinkActions],
]);

/** The heap action generator: popups and menus first, then the shell's and heap's actions. */
export const heapActions: ActionGenerator<ActionTemplate> = actions(() => {
  if (popupOpen() || collapsedMenuOpen()) return visualiserActions.generate();
  return shellAndHeapActions.generate();
});
