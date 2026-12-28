// Guided Bombadil actions for Play, the buffer and the timeline slider (2b.2).
// After the tour, seeding and opening every folder (as stepActions.ts does)
// they open short and long programs and compile them, then mostly click Play
// (also on a fresh session and with 30 or more steps ahead), Step forward and
// Play in one go (stepThenPlay), the slider (clicks, drags and keys) and the
// step buttons in short runs, also after the end. Moves inside a buffer
// (step buttons, slider, Play where no second buffer can start, Compile) come
// from playThenMove (bufferMoves.ts). Now and then they click Play and Compile
// in one go (playThenCompile), or Step forward and the slider (stepThenSlide):
// that move always comes before the new step. While a single step is fetched,
// the step buttons recover or the compiler loads they only wait: a real move
// could come before or after the step, and land elsewhere.
import { actions, registerCustomAction, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { compileInBuffer, playInBuffer, pointer, pressKey, sliderInBuffer, stepsInBuffer } from './bufferMoves.ts';
import { closedFolderClicks, setupActions, theme, toClick } from './debuggerActions.ts';
import { DEBUGGER_SELECTORS, sessionCell } from './debuggerExtractor.ts';
import { editorActions, tabClicks } from './editorActions.ts';
import { CUSTOM_ACTIONS } from './editorExtractor.ts';
import { isSliderKeyable, sliderClicks, sliderDrags, sliderEndClick, sliderKeys } from './sliderActions.ts';
import { pressOnStep, SLIDER_KEY_CODES, type SliderMove } from './sliderJumps.ts';
import {
  back,
  compile,
  filesNamed,
  forward,
  inputFile,
  isCompilerLoading,
  isRecovering,
  sideActions,
  stepButton,
  stepTargets,
  validFiles,
  type Stepping,
} from './stepActions.ts';
import { STEP_ICONS, stepCell } from './stepExtractor.ts';
import { BUFFER_STEPS } from './stepWatch.ts';

/** Programs that end within one buffer, and ones that run past it (linked_list_delete.c for 151 steps). */
const shortFiles = filesNamed(['hello.c', 'functions.c', 'counter.c', 'expr_calls.c', 'linked_list.c', 'loop_prepend.c']);
const longFiles = filesNamed(['append.c', 'bst.c', 'delete.c', 'linked_list_delete.c']);

const play = actions(() => stepTargets.current.play.map(toClick));

const playButton = (doc: Document): HTMLElement | null => doc.querySelector<HTMLElement>(DEBUGGER_SELECTORS.play);

/** Clicks Step forward, then Play in the same tick. */
const stepThenPlay = registerCustomAction(CUSTOM_ACTIONS.stepThenPlay, async (doc: Document) => {
  stepButton(doc, STEP_ICONS.forward)?.click();
  playButton(doc)?.click();
});

/** Home, Page Down and ArrowLeft leave the latest step; End and ArrowRight stay on it. */
const KEYS_IN_FETCH: SliderMove[] = (['home', 'pageDown', 'arrowLeft', 'arrowRight', 'end'] as const).map((key) => ({ key: SLIDER_KEY_CODES[key] }));
/** Those keys, and presses on the first, middle and latest step: each on one step, as with two allowed the page could move from one to the other (B10). */
const movesInFetch = (latest: number): SliderMove[] => [...KEYS_IN_FETCH, ...[0, Math.round(latest / 2), latest].map((step) => pressOnStep(step, latest))];

/** Clicks Step forward, then moves the slider in the same tick, before the new step can arrive (B10). */
const stepThenSlide = registerCustomAction(CUSTOM_ACTIONS.stepThenSlide, async (doc: Document, _win: Window, move: SliderMove) => {
  stepButton(doc, STEP_ICONS.forward)?.click();
  if ('click' in move) pointer(doc, move.click, move.click);
  else pressKey(doc, move.key);
});

/** Microtasks between Play and Compile: the buffer's first fetch starts, and on a recorded session ends, within a few. */
const COMPILE_AFTER = [1, 2, 3, 4, 6] as const;

/** Clicks Play, then Compile some microtasks later, before, during or after the buffer's first fetch. */
const playThenCompile = registerCustomAction(CUSTOM_ACTIONS.playThenCompile, async (doc: Document, _win: Window, microtasks: number) => {
  playButton(doc)?.click();
  for (let i = 0; i < microtasks; i += 1) await Promise.resolve();
  doc.querySelector<HTMLElement>(DEBUGGER_SELECTORS.compile)?.click();
});

const canStep = (): boolean => stepTargets.current.forward.length > 0;
const canPlay = (): boolean => stepTargets.current.play.length > 0;
const stepThenPlayAction = actions(() => (canStep() ? [stepThenPlay()] : []));
/** Only where Step forward fetches a step and the slider has another to go to. */
const stepThenSlideAction = actions(() => {
  const { watch } = stepCell.current;
  if (watch.status !== 'ready' || !canStep()) return [];
  const latest = watch.steps.length - 1;
  return latest > 0 && watch.index === latest ? movesInFetch(latest).map((move) => stepThenSlide(move)) : [];
});
const playThenCompileAction = actions(() => (canPlay() ? COMPILE_AFTER.map((microtasks) => playThenCompile(microtasks)) : []));

/** The slider: clicks, drags and, once its input has focus, mostly keys. */
const slider = actions(() =>
  weighted([
    [3, sliderClicks],
    [2, sliderDrags],
    [isSliderKeyable() ? 6 : 0, sliderKeys],
  ]).generate(),
);

/** No session: compile the open program if it should start, else open a short or long one. */
function startingActions(): ActionGenerator<ActionTemplate> {
  const expected = sessionCell.current.openProgram?.expected;
  const compileWeight = expected === 'starts' ? 12 : expected === 'either' ? 2 : 0;
  return weighted([
    [compileWeight, compile],
    [4, shortFiles],
    [4, longFiles],
    [1, inputFile],
    [1, validFiles],
    [expected === 'starts' ? 1 : 3, editorActions],
    [1, theme],
    [1, tabClicks],
  ]);
}

/** Restarting or leaving the session now and then (more often when it waits for input), so short and long programs both get played. */
const leaving = (times: number): [number, ActionGenerator<ActionTemplate>][] => [
  [2 * times, compile],
  [2 * times, playThenCompileAction],
  [2 * times, shortFiles],
  [2 * times, longFiles],
];

/**
 * A running session: Play (more when it would start a buffer, and then also
 * Play with a move inside the buffer), stepThenPlay, stepThenSlide, the
 * slider and the step buttons. Play keeps loading steps ahead, so the slider's
 * end is clicked to get back to the latest step, where stepThenSlide can fetch
 * one. A program reading input soon waits for it, and Play then loads
 * nothing, so it is left sooner.
 */
function readyActions(watch: Stepping): ActionGenerator<ActionTemplate> {
  const startsBuffer = watch.steps.length - watch.index < BUFFER_STEPS;
  const input = watch.program.readsInput;
  const inBuffer = startsBuffer && !input ? 1 : 0;
  return weighted([
    [startsBuffer ? (input ? 4 : 10) : 3, play],
    [input ? 1 : 5, stepThenPlayAction],
    [input ? 5 : 40, stepThenSlideAction],
    [watch.index < watch.steps.length - 1 ? 8 : 0, sliderEndClick],
    [6 * inBuffer, stepsInBuffer],
    [6 * inBuffer, sliderInBuffer],
    [2 * inBuffer, playInBuffer],
    [2 * inBuffer, compileInBuffer],
    [10, slider],
    [5, forward],
    [4, back],
    ...leaving(input ? 3 : 1),
    ...sideActions,
  ]);
}

/** After the end: the slider and the step buttons, stepThenPlay (only a step then), or another session. */
const finishedActions = weighted([
  [8, slider],
  [3, back],
  [3, forward],
  [1, stepThenPlayAction],
  ...leaving(2),
  ...sideActions,
]);

/** The timeline action generator: setup first, then starting, playing, stepping or waiting on the session. */
export const timelineActions: ActionGenerator<ActionTemplate> = actions(() => {
  const setup = setupActions();
  if (setup !== null) return setup;
  const folders = closedFolderClicks();
  if (folders.length > 0) return folders;
  if (sessionCell.current.compile.status === 'compiling' || isCompilerLoading()) return ['Wait'];
  const { watch } = stepCell.current;
  switch (watch.status) {
    case 'noSession':
      return startingActions().generate();
    // Bombadil sees a buffer only once it is over (or about to start, after
    // stepThenPlay): moves inside one come from playThenMove (bufferMoves.ts).
    case 'fetching':
    case 'fetchingThenPlay':
    case 'buffering':
    case 'broken':
      return ['Wait'];
    // A program waiting for input is stepped as any reading program; one stopped by Ctrl+C as one that finished.
    case 'ready':
    case 'waiting':
      return isRecovering(watch) ? ['Wait'] : readyActions(watch).generate();
    case 'finished':
    case 'stopped':
      return isRecovering(watch) ? ['Wait'] : finishedActions.generate();
    default:
      return watch satisfies never;
  }
});
