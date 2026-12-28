// Guided Bombadil actions for the linked list visualiser: the shell's own
// actions, plus now and then running an operation on a new list that is still
// fading in. An open popup takes priority so it never strands the run.
import { actions, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { popupOpen, visualiserActions } from './actions.ts';
import { newThenRunActions } from './newThenRun.ts';

const shellAndListActions = weighted([
  [24, visualiserActions],
  [1, newThenRunActions(['Delete at index', 'Insert at index', 'Prepend'])],
]);

/** The linked list action generator: popups first, then the shell's and list's actions. */
export const linkedListActions: ActionGenerator<ActionTemplate> = actions(() =>
  popupOpen() ? visualiserActions.generate() : shellAndListActions.generate(),
);
