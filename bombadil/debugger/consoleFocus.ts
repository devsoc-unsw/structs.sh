// Focusing the debugger console and typing into it (2b.3, 2c.2): keys and
// text go to the console only while its input has focus, so until then the
// action is a click on it.
import { actions, extract, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { toClick } from './debuggerActions.ts';
import { DEBUGGER_SELECTORS } from './debuggerExtractor.ts';
import { isConsoleFocused } from './consoleExtractor.ts';
import type { DraftLine } from './draftLine.ts';

type ConsoleTargets = { console: ClickTarget[]; focused: boolean };

export const consoleTargets = extract((state): ConsoleTargets => {
  const doc = state.document;
  const box = doc.querySelector(DEBUGGER_SELECTORS.console);
  const target = box ? clickTarget(doc, state.window, box) : null;
  return { console: target ? [target] : [], focused: isConsoleFocused(doc) };
});

const focusConsole = actions(() => consoleTargets.current.console.map(toClick));

/** A real key or text for the console, once its input has focus; until then a click to focus it. */
export const inConsole = (templates: () => ActionTemplate[]) =>
  actions(() => (consoleTargets.current.focused ? templates() : focusConsole.generate()));

export const typeLine = (regexp: string): ActionTemplate => ({ TypeText: { text: { Regexp: regexp } } });

const pressKey = (code: number) => inConsole(() => [{ PressKey: { code } }]);
export const enter = pressKey(13);
const backspace = pressKey(8);
const arrowLeft = pressKey(37);
const arrowRight = pressKey(39);
const deleteKey = pressKey(46);

type Weighted = [number, ActionGenerator<ActionTemplate>];

/**
 * The keys that edit a half-typed line or move its caret (draftLine.ts), with
 * the weights of those that can do something. At the prompt the caret stays
 * out of the prompt itself: the page refuses edits there, and where the caret
 * ends up then is the browser's choice. Delete at the end does nothing.
 */
export function lineKeys({ draft, caret }: DraftLine, weights: { backspace: number; left: number; right: number; delete: number }): Weighted[] {
  return [
    [caret > 0 ? weights.backspace : 0, backspace],
    [caret > 0 ? weights.left : 0, arrowLeft],
    [caret < draft.length ? weights.right : 0, arrowRight],
    [weights.delete, deleteKey],
  ];
}
