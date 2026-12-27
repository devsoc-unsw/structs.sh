// Focusing the debugger console and typing into it (2b.3, 2c.2): keys and
// text go to the console only while its input has focus, so until then the
// action is a click on it.
import { actions, extract, type ActionTemplate } from '@antithesishq/bombadil/browser';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { toClick } from './debuggerActions.ts';
import { DEBUGGER_SELECTORS } from './debuggerExtractor.ts';
import { isConsoleFocused } from './consoleExtractor.ts';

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
