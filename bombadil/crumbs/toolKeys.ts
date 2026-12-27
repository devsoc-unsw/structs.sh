// What a key does on the playback toolbar, the slider and the Speed menu
// (3a.7b), for the toolbar keys spec: the toolbar's focus event
// (toolFocus.ts), the Speed menu's (speedKeys.ts), the playback action
// (playbackWatch.ts) and words for the trace, from the watches of the state
// before alone, never from what the page shows after. A key elsewhere, and
// Tab but in the open Speed list, are keyEvents.ts's. On the toolbar the
// arrows, Home and End move between the buttons, Enter and Space press one,
// Escape hides its name. On the slider the arrows, PageUp, PageDown, Home and
// End move it and pause there, from the value it showed; while it plays the
// value may have gone on by `drift`. Unit tested in Node.
import type { FocusWatch } from './focusWatch.ts';
import type { PlaybackAction, PlaybackWatch, Range } from './playbackWatch.ts';
import { litBy, typedFrom, type SpeedKeyEvent, type SpeedKeys } from './speedKeys.ts';
import { movedTo, type ToolFocus, type ToolFocusEvent } from './toolFocus.ts';

export const TOOL_KEYS = { tab: 9, enter: 13, escape: 27, space: 32, pageUp: 33, pageDown: 34, end: 35, home: 36, left: 37, up: 38, right: 39, down: 40 } as const;
export type ToolKey = keyof typeof TOOL_KEYS;
export const digitKey = (digit: number): number => 48 + digit;

export type ToolKeyAt = {
  focus: FocusWatch; tools: ToolFocus; speed: SpeedKeys; playback: PlaybackWatch;
  /** The slider as the state before showed it, and how much further it can have played by the time of the key. */
  slider: number | null; drift: number;
  /** The slider may lie between two tenths (onTenth): one that shows 0 or 100 may be just short of it. */
  between: boolean;
};
export type ToolKeyEffect = { tools: ToolFocusEvent | null; speed: SpeedKeyEvent | null; playback: PlaybackAction | null; words: string[] };

export type SlideKey = 'left' | 'right' | 'up' | 'down' | 'pageUp' | 'pageDown' | 'home' | 'end';

/** How far a run can play in `ms` at `speed`, at most: 6 of the slider a second per unit of speed (the shortest run). */
export const driftOf = (speed: number, ms: number): number => (6 * speed * ms) / 1000;

/** Words said of each key too: a digit that chose a speed, and the keys that do nothing. */
const BY_KEY: readonly string[] = ['typed', 'deadTool', 'deadSlide', 'deadSpeed'];
/** The words of an effect with, for those, the key added (`typed:4`, `deadTool:up`; `deadList:left` in the open Speed list), so each is owed by name. */
export function wordsByKey(effect: ToolKeyEffect, code: number, listOpen: boolean): string[] {
  const key = keyName(code) ?? digitOf(code);
  if (key === null) return effect.words;
  return effect.words.flatMap((word) => (BY_KEY.includes(word) ? [word, `${word === 'deadSpeed' && listOpen ? 'deadList' : word}:${key}`] : [word]));
}

/** Whether PageUp and PageDown go a full ten from here, well away from both ends. */
export const inMiddle = (slider: number): boolean => slider >= 15 && slider <= 85;

/**
 * The word of a page key from the middle of the slider, by whether it played
 * (`slide:pageDown:playing`), or null: only when wherever it may land is past
 * `from`, the value shown before, so one that did nothing cannot earn it. And
 * `slide:right:playing`, for a Right that must not jump far.
 */
export function middleWord(effect: ToolKeyEffect, from: number | null, playing: boolean): string | null {
  const { playback } = effect;
  if (playback?.type !== 'slide' || from === null || !inMiddle(from)) return null;
  if (effect.words.includes('slide:right')) return playing ? 'slide:right:playing' : null;
  const as = playing ? 'playing' : 'paused';
  // Compared in whole tenths, as sums of tenths are not exact.
  const [low, high, was] = [playback.to.min, playback.to.max, from].map((value) => Math.round(value * 10));
  // Left alone, it plays on to at most `to.max` less the ten; how far is not known where that is cut off at 100.
  if (effect.words.includes('slide:pageUp')) return low > high - 100 && (!playing || high < 1000) ? `slide:pageUp:${as}` : null;
  return effect.words.includes('slide:pageDown') && high < was ? `slide:pageDown:${as}` : null;
}

const NONE: ToolKeyEffect = { tools: null, speed: null, playback: null, words: [] };
const only = (...words: string[]): ToolKeyEffect => ({ ...NONE, words });

/** The key name of a code, or null for any other key (a digit, say). */
export const keyName = (code: number): ToolKey | null => (Object.keys(TOOL_KEYS) as ToolKey[]).find((key) => TOOL_KEYS[key] === code) ?? null;
/** The digit of a code, or null. */
const digitOf = (code: number): string | null => (code >= 48 && code <= 57 ? String(code - 48) : null);

const tenths = (value: number): number => Math.round(value * 10) / 10;
const clamp = (value: number): number => Math.min(100, Math.max(0, value));
const CHANGE: Readonly<Record<Exclude<SlideKey, 'home' | 'end'>, number>> = { left: -0.1, down: -0.1, right: 0.1, up: 0.1, pageUp: 10, pageDown: -10 };

/** Where a slider key goes from `from`; null when it does nothing. moving: it plays, so it may have gone on by up to `drift`. */
export function slideRange(key: SlideKey, from: number, moving: boolean, drift: number): Range | null {
  if (key === 'home' || key === 'end') {
    const to = key === 'home' ? 0 : 100;
    return !moving && tenths(from) === to ? null : { min: to, max: to };
  }
  const change = CHANGE[key];
  const min = tenths(clamp(from + change));
  if (moving) return { min, max: tenths(clamp(clamp(from + drift) + change)) };
  return min === tenths(from) ? null : { min, max: min };
}

/**
 * Whether the slider rests on a tenth of its value: a slider key, Back to the
 * start and the end bring it to one, and so does Previous when it lands on the
 * very start; Next, Previous, Pause and playing else leave it between two
 * (B58). `was`: as it was; `action`: the one just taken, if any; `watch`: the
 * playback watch now.
 */
export function onTenth(was: boolean, action: PlaybackAction | null, watch: PlaybackWatch): boolean {
  const { status } = watch;
  if (status === 'complete' || (status === 'paused' && watch.exact && watch.place.step === 0)) return true;
  if (action !== null) return action.type === 'slide' || action.type === 'start' || action.type === 'end';
  return status === 'paused' || status === 'landing' ? was : false;
}

/**
 * Where a slider key may land from between two tenths, `to` being
 * slideRange's: the page shows the value rounded, but steps an arrow from the
 * tenth below it (above, going down), so it may move a tenth less than from
 * the value shown (B58). A page key adds ten and rounds, so it does not, and
 * neither does an arrow that only goes on to the end `shown` already.
 */
export function offGridRange(key: SlideKey, to: Range, shown: number | null): Range {
  if (to.min === shown && to.max === shown) return to;
  switch (key) {
    case 'right':
    case 'up':
      return { min: tenths(clamp(to.min - 0.1)), max: to.max };
    case 'left':
    case 'down':
      return { min: to.min, max: tenths(clamp(to.max + 0.1)) };
    case 'pageUp':
    case 'pageDown':
    case 'home':
    case 'end':
      return to;
    default:
      return key satisfies never;
  }
}

const ACTION_OF: Readonly<Record<ToolFocus['stop'], PlaybackAction>> = {
  start: { type: 'start' }, back: { type: 'back' }, play: { type: 'toggle' }, next: { type: 'next' }, end: { type: 'end' },
};

/** A key on the toolbar. */
function onToolbar(key: ToolKey | null, at: ToolKeyAt): ToolKeyEffect | null {
  const { tools } = at;
  switch (key) {
    case 'tab':
      return null;
    case 'left':
    case 'right':
    case 'home':
    case 'end': {
      const to = movedTo(tools.stop, key);
      if (to === tools.stop) return only('toolStay');
      const wrapped = (key === 'right' && tools.stop === 'end') || (key === 'left' && tools.stop === 'start');
      return { ...NONE, tools: { type: 'moved', way: key }, words: [`tool:${key}`, ...(wrapped ? ['toolWrap'] : [])] };
    }
    case 'enter':
    case 'space': {
      const idle = at.playback.status === 'idle';
      // On a button that is off they do nothing: its name stays too.
      return idle ? only('deadTool') : { ...NONE, tools: { type: 'pressed' }, playback: ACTION_OF[tools.stop], words: [`press:${key}`] };
    }
    case 'escape':
      return { ...NONE, tools: { type: 'pressed' }, words: [tools.status === 'inside' && tools.named ? 'hideName' : 'deadEscape'] };
    default:
      return only('deadTool');
  }
}

const SLIDE_KEYS: readonly ToolKey[] = ['left', 'right', 'up', 'down', 'pageUp', 'pageDown', 'home', 'end'];
export const isSlideKey = (key: ToolKey | null): key is SlideKey => key !== null && SLIDE_KEYS.includes(key);

/** A key on the slider. */
function onSlider(key: ToolKey | null, at: ToolKeyAt): ToolKeyEffect | null {
  if (key === 'tab') return null;
  const { playback, slider } = at;
  if (!isSlideKey(key) || slider === null || playback.status === 'idle') return only('deadSlide');
  const moving = playback.status === 'playing' || playback.status === 'landing';
  const to = slideRange(key, slider, moving, at.drift);
  if (to !== null) return { ...NONE, playback: { type: 'slide', to }, words: [`slide:${key}`] };
  // Paused just past the start the slider shows 0, and just before the end 100: a key that way still goes to the end itself.
  return at.between ? { ...NONE, playback: { type: 'slide', to: { min: slider, max: slider } }, words: [`edge:${key}`] } : only('deadSlide');
}

const OPEN_AT: Partial<Record<ToolKey, 'chosen' | 'first' | 'last'>> = { enter: 'chosen', space: 'chosen', up: 'chosen', down: 'chosen', home: 'first', end: 'last' };
const MOVE_BY: Partial<Record<ToolKey, Extract<SpeedKeyEvent, { type: 'moved' }>['by']>> = {
  up: 'up', down: 'down', pageUp: 'pageUp', pageDown: 'pageDown', home: 'first', end: 'last',
};

/** A key on the Speed menu. */
function onSpeed(key: ToolKey | null, digit: string | null, at: ToolKeyAt): ToolKeyEffect | null {
  const { speed } = at;
  if (speed.status === 'closed') {
    if (key === 'tab') return null;
    if (digit !== null) {
      const to = typedFrom(speed.speed, digit);
      return to === null || to === speed.speed ? only('deadSpeed') : { ...NONE, speed: { type: 'typed', digit }, words: ['typed'] };
    }
    const opens = key === null ? undefined : OPEN_AT[key];
    return opens === undefined ? only('deadSpeed') : { ...NONE, speed: { type: 'opened', at: opens }, words: [`open:${key}`] };
  }
  if (digit !== null) {
    const to = typedFrom(speed.lit, digit);
    return to === null || to === speed.lit ? only('deadSpeed') : { ...NONE, speed: { type: 'typed', digit }, words: ['lit:typed'] };
  }
  switch (key) {
    case 'tab':
    case 'escape':
      return { ...NONE, speed: { type: 'dropped' }, words: [`close:${key}`] };
    case 'enter':
    case 'space':
      return { ...NONE, speed: { type: 'chose' }, words: [`close:${key}`, ...(speed.lit !== speed.speed ? ['newSpeed'] : [])] };
    default: {
      const by = key === null ? undefined : MOVE_BY[key];
      if (by === undefined) return only('deadSpeed');
      const wrapped = (by === 'up' || by === 'down') && litBy(speed.lit, by).wrapped;
      return { ...NONE, speed: { type: 'moved', by }, words: [`lit:${key}`, ...(wrapped ? ['litWrap'] : [])] };
    }
  }
}

/** Null when the key is none of this module's: keyEvents.ts says what it does. */
export function toolKeyEffectOf(code: number, at: ToolKeyAt): ToolKeyEffect | null {
  const { focus } = at;
  if (focus.status !== 'on') return null;
  const key = keyName(code);
  switch (focus.stop) {
    case 'toolbar':
      return onToolbar(key, at);
    case 'slider':
      return onSlider(key, at);
    case 'speed':
      return onSpeed(key, digitOf(code), at);
    default:
      return null;
  }
}
