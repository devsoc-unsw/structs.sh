// Bombadil extraction for the toolbar keys spec (3a.7b): the play reader
// (playReader.ts) driven by keys, with the focus and the help (focusReader.ts),
// the toolbar's Tab stop (toolFocus.ts) and the Speed menu by keys
// (speedKeys.ts), in one cell. Each state the key pressed acts, from the
// watches of the state before, on the toolbar, the slider or Speed
// (toolKeys.ts), or else as keyEvents.ts says (Tab in the open Speed list
// both closes it and moves on). A key's playback action stands for the click
// on that button or the slider, so every check of 3a.5 holds for it. The
// slider's value may have played on since it was seen by `drift`: up to the
// shortest run's pace at the speed shown, for the time since the state before
// 100ms more, and for how old the frame was that showed it. Within 1s of each move of the toolbar's watch the page
// shows its Tab stop, focus and tooltip, and within 1s of each key on Speed
// the menu shows its watch. The trace's words: those of 3a.5 (a slider key is
// control `slide`), the focus reader's, each key's (toolKeys.ts),
// `edge:<key>` for a key that only goes on to the end the slider shows,
// `slide:pageUp:paused` or `:playing` (and pageDown's) for a page key from the
// middle that must be seen to move the slider, `slide:right:playing`, and `toolBack` when a Tab lands on a toolbar whose stop is not `start`.
import { extract, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { createFocusReader, keyCodeOf, type FocusPart } from './focusReader.ts';
import { AWAY, type FocusWatch } from './focusWatch.ts';
import type { ToolbarClick } from './playEvents.ts';
import { createPlayReader, type PlayModel } from './playReader.ts';
import { IDLE, type PlaybackWatch } from './playbackWatch.ts';
import type { RunEvent } from './runWatch.ts';
import { SPEED_CLOSED, speedKeyDifference, speedKeyTransition, type SpeedKeys } from './speedKeys.ts';
import { OUTSIDE, followFocus, toolFocusDifference, toolFocusTransition, type ToolFocus } from './toolFocus.ts';
import { TOOL_KEYS, driftOf, isSlideKey, keyName, offGridRange, onTenth, middleWord, toolKeyEffectOf, wordsByKey, type ToolKeyEffect } from './toolKeys.ts';
import { readSpeedKeys, readTools } from './toolKeyPage.ts';

export type ToolKeyModel = Omit<PlayModel, 'waitFor'> & FocusPart & {
  /** The toolbar's Tab stop and focus. */
  tools: ToolFocus;
  /** The page's toolbar against `tools`; null while no game is shown. */
  toolsDifference: string | null;
  /** Changes with each move of `tools`, and each arrival; null while away. toolbarFocusMatches is about it. */
  toolsMove: string | null;
  /** The Speed menu by keys; speedDifference and speedMove are about it. */
  speedKeys: SpeedKeys;
  /** The generator only waits: for what the play reader waits for, or for the focus, the help or the toolbar's focus to match. */
  waitFor: PlayModel['waitFor'] | 'focus' | 'help' | 'tools';
};

/** The generator waits for the toolbar's focus or the Speed menu at most this long: 1s over their properties. */
const MATCH_WAIT_MS = 2000;
/** How late after the state before a key may come, over the time between the two states. */
const KEY_LATE_MS = 100;
/** A frame older than this says too little of the pace: playback may have gone on well past what it shows. */
const STALE_MS = 100;

/** How long ago the frame the page shows began, in ms: on a busy page playback has gone on since. */
function frameAge(state: State): number {
  const frame = Number(state.document.timeline.currentTime ?? NaN);
  const age = state.window.performance.now() - frame;
  return Number.isFinite(age) ? Math.max(0, age) : 0;
}

/** The click a key's playback action stands for: on the button that is the toolbar's stop, or on the slider (`tenth`: resting on a tenth; `shown`: the value it showed). */
function clickOf(effect: ToolKeyEffect | null, tools: ToolFocus, code: number | null, tenth: boolean, shown: number | null): ToolbarClick | null {
  const action = effect?.playback ?? null;
  if (action === null) return null;
  if (action.type !== 'slide') return { kind: 'button', name: tools.stop, on: true };
  const key = code === null ? null : keyName(code);
  return { kind: 'slide', how: 'slide', to: isSlideKey(key) && !tenth ? offGridRange(key, action.to, shown) : action.to, on: true };
}

function createToolKeyReader(): (state: State) => ToolKeyModel {
  let click: ToolbarClick | null = null;
  let pending: RunEvent[] = [];
  const readPlay = createPlayReader({ toolbar: () => click, events: () => pending });
  const focusReader = createFocusReader();
  let focus: FocusWatch = AWAY;
  let tools: ToolFocus = OUTSIDE;
  let speed: SpeedKeys = SPEED_CLOSED;
  let arrival: string | null = null;
  /** The toolbar as the state before showed it, when, and how old the frame shown was then (ms). */
  let before: { playback: PlaybackWatch; slider: number | null; speed: number; at: number; age: number } = { playback: IDLE, slider: null, speed: 1, at: Date.now(), age: 0 };
  /** Whether the slider rests on a tenth, not between two (toolKeys.ts, onTenth). */
  let tenth = false;
  let counts = { tools: 0, speed: 0 };
  let checks: { tools: Check; speed: Check } = { tools: NO_CHECK, speed: NO_CHECK };

  return (state: State): ToolKeyModel => {
    const now = Date.now();
    const code = keyCodeOf(state.lastAction);
    const drift = driftOf(before.speed, now - before.at + before.age + KEY_LATE_MS);
    const effect = code === null ? null : toolKeyEffectOf(code, { focus, tools, speed, playback: before.playback, slider: before.slider, drift, between: !tenth });
    const keyEffect = code === null || (effect !== null && code !== TOOL_KEYS.tab) ? null : focusReader.effectOf(code);
    click = clickOf(effect, tools, code, tenth, before.slider);
    pending = keyEffect?.run ? [keyEffect.run] : [];
    const play = readPlay(state);
    tenth = onTenth(tenth, effect?.playback ?? null, play.playback);
    click = null;
    pending = [];
    const read = focusReader.read(state, play, keyEffect);
    const did = [...play.did, ...read.did];

    // The toolbar's stop and the Speed menu, by the key of the state before's focus.
    const toolsWas = tools;
    const speedWas = speed;
    const onSpeed = effect !== null && focus.status === 'on' && focus.stop === 'speed';
    if (play.arrival !== arrival) {
      tools = toolFocusTransition(tools, { type: 'arrived' });
      speed = speedKeyTransition(speed, { type: 'arrived' });
    } else if (effect !== null) {
      did.push(...(code === null ? effect.words : wordsByKey(effect, code, speed.status === 'open')));
      const middle = middleWord(effect, before.slider, before.playback.status === 'playing');
      if (middle !== null) did.push(middle);
      if (effect.tools !== null) tools = toolFocusTransition(tools, effect.tools);
      if (effect.speed !== null) speed = speedKeyTransition(speed, effect.speed);
    }
    const outside = tools.status === 'outside';
    tools = followFocus(tools, read.part.focus);
    if (outside && tools.status === 'inside' && tools.stop !== 'start') did.push('toolBack');
    const arrived = play.arrival !== arrival;
    if (tools !== toolsWas || arrived) counts = { ...counts, tools: counts.tools + 1 };
    if (speed !== speedWas || onSpeed || arrived) counts = { ...counts, speed: counts.speed + 1 };
    arrival = play.arrival;
    focus = read.part.focus;

    // The page against the toolbar's watch and the Speed menu's.
    const onCrumbs = play.path === CRUMBS_PATH;
    const seenTools = onCrumbs ? readTools(state.document, state.window) : null;
    const seenSpeed = onCrumbs ? readSpeedKeys(state.document, state.window) : null;
    const inGame = play.watch.status !== 'away' && play.watch.status !== 'loading';
    const toolsDifference = inGame ? toolFocusDifference(tools, seenTools) : null;
    const speedDifference = inGame ? speedKeyDifference(speed, seenSpeed) : null;
    const toolsMove = arrival && `${arrival}:${counts.tools}`;
    const speedMove = arrival && `${arrival}:${counts.speed}`;
    const was = checks;
    checks = {
      tools: checkTransition(checks.tools, checkEvent(toolsMove, toolsDifference !== null, now)),
      speed: checkTransition(checks.speed, checkEvent(speedMove, speedDifference !== null, now)),
    };
    did.push(...checkWords('tools', was.tools, checks.tools), ...checkWords('speedKeys', was.speed, checks.speed));
    const waiting = (check: Check) => check.status === 'open' && now - check.since < MATCH_WAIT_MS;

    // A key lands where the watches say: on the toolbar, on its stop's button; in the open Speed list, on the lit speed.
    const onToolbar = focus.status === 'on' && focus.stop === 'toolbar';
    const focusSeen = speed.status === 'open'
      ? focus.status === 'on' && focus.stop === 'speed' && seenSpeed?.open === true && seenSpeed.lit === speed.lit
      : read.part.focusSeen && (!onToolbar || (tools.status === 'inside' && seenTools?.focused === tools.stop));
    const age = frameAge(state);
    before = { playback: play.playback, slider: play.toolbar?.slider ?? null, speed: parseFloat(play.toolbar?.speed ?? '') || 1, at: now, age };
    return {
      ...play,
      ...read.part,
      // A Tab, the help, a toolbar move or a key on Speed is something going on too.
      activity: play.activity === null ? null : `${play.activity}:${read.counts}:${counts.tools}:${counts.speed}`,
      focusSeen,
      // Not known from a stale frame: the generator then goes by the speed (toolKeyVisits.ts, nearEnd).
      secondsToEnd: age > STALE_MS ? null : play.secondsToEnd,
      tools,
      toolsDifference,
      toolsMove,
      speedKeys: speed,
      speedDifference,
      speedMove,
      waitFor: play.waitFor ?? read.waitFor ?? (waiting(checks.tools) ? 'tools' : waiting(checks.speed) ? 'speed' : null),
      did,
    };
  };
}

/** The play model by keys, the focus, the help, the toolbar's stop and the Speed menu against the page, and what the generator may do. */
export const toolKeyCell = extract(createToolKeyReader());
