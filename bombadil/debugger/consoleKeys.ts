// Custom actions for the debugger console (2b.3). Ctrl+D and Ctrl+C are in
// consoleKeyDown.ts; these press Enter on the draft already typed together
// with Step forward, Play or Compile in the same tick. None types anything
// itself.
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import { keyDown } from './consoleKeyDown.ts';
import { DEBUGGER_SELECTORS } from './debuggerExtractor.ts';
import { CUSTOM_ACTIONS } from './editorExtractor.ts';
import { stepButton } from './stepActions.ts';
import { isBuffering, readStepPage, STEP_ICONS } from './stepExtractor.ts';
import { shownIndexOf } from './stepTimeline.ts';
import { BUFFER_STEPS } from './stepWatch.ts';

/** A custom action gives up waiting for a buffer after this; bufferSettles judges a buffer that never ends. */
const GIVE_UP_MS = 5_000;

const pressEnter = (doc: Document): void => keyDown(doc, 'Enter', false);
const clickForward = (doc: Document): void => stepButton(doc, STEP_ICONS.forward)?.click();
const clickPlay = (doc: Document): void => doc.querySelector<HTMLElement>(DEBUGGER_SELECTORS.play)?.click();
const clickCompile = (doc: Document): void => doc.querySelector<HTMLElement>(DEBUGGER_SELECTORS.compile)?.click();

async function microtasks(count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) await Promise.resolve();
}

/**
 * Enter on the draft and Step forward in the same tick, in either order.
 * 'endAfter' presses Enter first, and Ctrl+D while that step still waits for
 * the program to run on the new line: the step must then come from the run
 * with the input ended, not get lost.
 */
export const enterAndStep = registerCustomAction(CUSTOM_ACTIONS.enterAndStep, async (doc: Document, _win: Window, order: string) => {
  if (order !== 'stepFirst') pressEnter(doc);
  clickForward(doc);
  if (order === 'stepFirst') pressEnter(doc);
  if (order !== 'endAfter') return;
  await microtasks(3);
  keyDown(doc, 'd', true);
});

/** Resolves once Play's spinner has shown and gone, or after GIVE_UP_MS. */
function untilBufferOver(doc: Document): Promise<void> {
  return new Promise((resolve) => {
    let seen = false;
    const over = (): boolean => {
      seen ||= isBuffering(doc);
      return seen && !isBuffering(doc);
    };
    const finish = () => {
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    };
    const observer = new MutationObserver(() => {
      if (over()) finish();
    });
    const timer = setTimeout(finish, GIVE_UP_MS);
    if (over()) finish();
    else observer.observe(doc.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
}

/**
 * Play, then Enter on the draft some microtasks later. When Play starts a
 * buffer it waits inside the page until the buffer is over, so the next state
 * sees how it ended (it may stop early: Play may have asked before the input came).
 */
export const playThenEnter = registerCustomAction(CUSTOM_ACTIONS.playThenEnter, async (doc: Document, _win: Window, after: number) => {
  const page = readStepPage(doc);
  const startsBuffer = page !== null && page.max + 1 - shownIndexOf(page) < BUFFER_STEPS;
  clickPlay(doc);
  await microtasks(after);
  pressEnter(doc);
  if (startsBuffer) await untilBufferOver(doc);
});

/** Enter on the draft, then Compile in the same tick: the new session must not get the old input. */
export const enterThenCompile = registerCustomAction(CUSTOM_ACTIONS.enterThenCompile, async (doc: Document) => {
  pressEnter(doc);
  clickCompile(doc);
});

/** Step forward, then Ctrl+C in the same tick: stopped, no step added. */
export const stepThenInterrupt = registerCustomAction(CUSTOM_ACTIONS.stepThenInterrupt, async (doc: Document) => {
  clickForward(doc);
  keyDown(doc, 'c', true);
});

/** Compile, then Ctrl+C some microtasks later: the compile is dropped and the page stays cleared. */
export const compileThenInterrupt = registerCustomAction(
  CUSTOM_ACTIONS.compileThenInterrupt,
  async (doc: Document, _win: Window, after: number) => {
    clickCompile(doc);
    await microtasks(after);
    keyDown(doc, 'c', true);
  },
);

/** Microtasks between Play and Enter (the buffer's first fetch settles within about 3), and between Compile and Ctrl+C. */
export const ENTER_AFTER_PLAY = [0, 1, 2, 3, 4] as const;
export const INTERRUPT_AFTER_COMPILE = [0, 1, 2, 3] as const;
