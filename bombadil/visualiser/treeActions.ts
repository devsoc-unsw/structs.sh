// Guided Bombadil actions for the tree visualisers: the shell's own actions,
// plus now and then filling the value input with a value already in the tree,
// so Delete, rotations and duplicate Inserts hit real nodes rather than
// mostly missing ones, and now and then running an operation on a new tree
// that is still fading in. An open popup takes priority so it never strands
// the run.
import {
  actions,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { popupOpen, visualiserActions } from './actions.ts';
import { labelOf, operationInputs, operationsCell, SELECTORS } from './extractors.ts';
import { classifyVisualiserInputKind } from './parsers.ts';
import { newThenRunActions } from './newThenRun.ts';
import { treeCell } from './treeExtractor.ts';

/** The operations form only accepts values from 0 to 99. */
const MIN_VALUE = 0;
const MAX_VALUE = 99;

/** Fills the single-value input with `value` and submits the selected operation. */
const fillExistingTreeValue = registerCustomAction(
  'fillExistingTreeValue',
  async (doc: Document, win: Window, value: number) => {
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
    setValue.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    // Let React commit the controlled input value before submitting the form.
    await new Promise<void>((resolve) =>
      win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve())),
    );
    input.form?.requestSubmit();
  },
);

/** Filling the value input with each distinct in-range value the tree shows. */
const existingTreeValueActions = actions(() => {
  if (popupOpen()) return [];
  const ops = operationsCell.current;
  if (ops.kind !== 'present' || !ops.inputs.some((input) => input.kind === 'value')) return [];
  const tree = treeCell.current;
  if (tree.kind !== 'drawn') return [];
  const values = new Set<number>();
  for (const { label } of tree.nodes) {
    if (label.kind !== 'integer' || !Number.isInteger(label.value)) continue;
    if (label.value >= MIN_VALUE && label.value <= MAX_VALUE) values.add(label.value);
  }
  return Array.from(values, (value) => fillExistingTreeValue(value));
});

/** Mostly the shell's own actions, now and then aiming the value input at an existing node. */
const shellAndTreeActions = weighted([
  [20, visualiserActions],
  [4, existingTreeValueActions],
  [1, newThenRunActions(['Delete', 'Rotate left', 'Rotate right'])],
]);

/** The tree action generator: popups first, then the shell's and tree's actions. */
export const treeActions: ActionGenerator<ActionTemplate> = actions(() => {
  if (popupOpen()) return visualiserActions.generate();
  return shellAndTreeActions.generate();
});
