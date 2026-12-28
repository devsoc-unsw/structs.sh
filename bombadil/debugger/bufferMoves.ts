// Moves made inside a buffer (2b.2). A buffer keeps the page busy for its
// 60-110ms: Bombadil only captures a state once the page stops repainting,
// and timers and real input wait until the buffer is over. So playThenMove
// clicks Play, lets the buffer load some steps, records what the page shows
// then (stepExtractor.ts observes it as a state of its own) and moves in the
// same microtask: a step button, Play, Compile, or the slider through the
// same mouse and key events MUI gets from a real pointer or keyboard.
import { actions, registerCustomAction, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import { DEBUGGER_SELECTORS } from './debuggerExtractor.ts';
import { CUSTOM_ACTIONS, SLIDER_INPUT } from './editorExtractor.ts';
import { SLIDER_KEY_CODES } from './sliderJumps.ts';
import { stepButton, stepTargets } from './stepActions.ts';
import { isBuffering, readStepPage, recordBufferMoment, SLIDER, STEP_ICONS } from './stepExtractor.ts';
import type { StepAction, StepPage } from './stepWatch.ts';

/** Slider moves use fractions of the rail, and key codes. */
export type BufferMove =
  | 'forward'
  | 'back'
  | 'play'
  | 'compile'
  | { click: number }
  | { drag: [number, number] }
  | { key: number };

/** Steps the buffer has loaded before the move. At 0 forward is still disabled at the latest step. */
const MOVE_AFTER = [0, 1, 6, 15, 27] as const;
/** A buffer that never ends fails bufferSettles; the action itself gives up waiting after this. */
const GIVE_UP_MS = 5_000;

const KEY_NAMES: Record<number, string> = {
  [SLIDER_KEY_CODES.pageUp]: 'PageUp',
  [SLIDER_KEY_CODES.pageDown]: 'PageDown',
  [SLIDER_KEY_CODES.end]: 'End',
  [SLIDER_KEY_CODES.home]: 'Home',
  [SLIDER_KEY_CODES.arrowLeft]: 'ArrowLeft',
  [SLIDER_KEY_CODES.arrowUp]: 'ArrowUp',
  [SLIDER_KEY_CODES.arrowRight]: 'ArrowRight',
  [SLIDER_KEY_CODES.arrowDown]: 'ArrowDown',
};

/** A pointer press (and moves) on the slider and its release, as MUI listens for them. */
export function pointer(doc: Document, from: number, to: number): void {
  const slider = doc.querySelector(SLIDER);
  if (!slider) return;
  const box = slider.getBoundingClientRect();
  const y = box.top + box.height / 2;
  const at = (fraction: number) => ({ clientX: box.left + box.width * fraction, clientY: y, bubbles: true, cancelable: true });
  slider.dispatchEvent(new MouseEvent('mousedown', { ...at(from), button: 0, buttons: 1 }));
  // MUI ignores the first moves of a drag.
  if (to !== from) for (let i = 0; i < 4; i += 1) doc.dispatchEvent(new MouseEvent('mousemove', { ...at(to), buttons: 1 }));
  doc.dispatchEvent(new MouseEvent('mouseup', { ...at(to), button: 0 }));
}

/** A key press on the slider, which takes focus first. */
export function pressKey(doc: Document, code: number): void {
  const input = doc.querySelector<HTMLElement>(SLIDER_INPUT);
  input?.focus();
  input?.dispatchEvent(new KeyboardEvent('keydown', { key: KEY_NAMES[code], bubbles: true, cancelable: true }));
}

/**
 * Makes the move and returns what it should do to the timeline: nothing
 * ('other') for a disabled Step forward and for the slider, which ignores
 * input while loading. Once the buffer is over the slider is left alone: MUI
 * can drop a move when events come faster than renders. Compile is 'other'
 * here; debuggerExtractor.ts follows the compile.
 */
function move(doc: Document, page: StepPage, chosen: BufferMove): StepAction {
  if (chosen === 'forward' || chosen === 'back') {
    stepButton(doc, chosen === 'forward' ? STEP_ICONS.forward : STEP_ICONS.back)?.click();
    return chosen === 'forward' && page.forwardDisabled ? 'other' : chosen;
  }
  if (chosen === 'play' || chosen === 'compile') {
    doc.querySelector<HTMLElement>(chosen === 'play' ? DEBUGGER_SELECTORS.play : DEBUGGER_SELECTORS.compile)?.click();
    return chosen === 'play' ? 'play' : 'other';
  }
  if (!page.buffering) return 'other';
  if ('click' in chosen) pointer(doc, chosen.click, chosen.click);
  else if ('drag' in chosen) pointer(doc, chosen.drag[0], chosen.drag[1]);
  else pressKey(doc, chosen.key);
  return 'other';
}

/** Resolves once the timeline has `count` steps or the buffer is over (in a mutation callback, before the next step). */
function untilLoaded(doc: Document, count: number, then: () => void): Promise<void> {
  return new Promise((resolve) => {
    const ready = () => !isBuffering(doc) || (readStepPage(doc)?.max ?? -1) + 1 >= count;
    const finish = () => {
      observer.disconnect();
      clearTimeout(timer);
      then();
      resolve();
    };
    const observer = new MutationObserver(() => {
      if (ready()) finish();
    });
    const timer = setTimeout(finish, GIVE_UP_MS);
    if (ready()) finish();
    else observer.observe(doc.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
}

/** Clicks Play, waits until the buffer has loaded `after` steps (or is over), records the page and makes the move. */
const playThenMove = registerCustomAction(
  CUSTOM_ACTIONS.playThenMove,
  async (doc: Document, _win: Window, after: number, chosen: BufferMove) => {
    const before = (readStepPage(doc)?.max ?? -1) + 1;
    doc.querySelector<HTMLElement>(DEBUGGER_SELECTORS.play)?.click();
    // The spinner shows within a microtask of the click.
    await Promise.resolve();
    await untilLoaded(doc, before + after, () => {
      const page = readStepPage(doc);
      if (page !== null) recordBufferMoment({ page, action: move(doc, page, chosen) });
    });
  },
);

const SLIDER_CLICKS: BufferMove[] = [{ click: 0.05 }, { click: 0.5 }, { click: 0.95 }];
const SLIDER_DRAGS: BufferMove[] = [{ drag: [0.2, 0.8] }, { drag: [0.8, 0.1] }, { drag: [0.5, 1.2] }];
const SLIDER_KEYS: BufferMove[] = Object.values(SLIDER_KEY_CODES).map((key) => ({ key }));

const movesAt = (moves: readonly BufferMove[]) =>
  actions((): ActionTemplate[] =>
    stepTargets.current.play.length > 0 ? MOVE_AFTER.flatMap((after) => moves.map((chosen) => playThenMove(after, chosen))) : [],
  );

/** Play, then a step button, Play again (where no second buffer can start), Compile or the slider during the buffer. */
export const stepsInBuffer = movesAt(['forward', 'back']);
export const playInBuffer = movesAt(['play']);
export const compileInBuffer = movesAt(['compile']);
export const sliderInBuffer = weighted([
  [1, movesAt(SLIDER_CLICKS)],
  [1, movesAt(SLIDER_DRAGS)],
  [1, movesAt(SLIDER_KEYS)],
]);
