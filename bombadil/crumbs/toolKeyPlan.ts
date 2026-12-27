// What the toolbar keys spec's generator (toolKeyActions.ts) does, as acts
// for playPlan.ts's reducer, and the pure policies it chooses keys by. A game
// is played one segment at a time (playPlan.ts, segmentOf): before a try (now
// and then the idle toolbar and Speed, now and then a swap, then Run), the try
// (a lap, then an ending) and the replay after it (a rest the first time, a
// lap, then what follows). A lap Tabs round the page and stops on the way at
// the toolbar for 1 to 4 moves, at the slider for 1 to 4 keys and at Speed
// for at most one visit, in that order, so one lap can use all three. Each act
// names the stop it is done on, and the generator Tabs there first. The keys
// on each stop are chosen as they come up, by what the page shows then, those
// whose words (`times`) are still owed weighing most. The shortest paths go
// round the ends where that is shorter. Unit tested in Node; it registers no
// extractor.
import type { Stop } from './focusWatch.ts';
import { useWords, type Phase } from './playMoves.ts';
import { BUTTONS, type ButtonName, type Stages } from './playbackWatch.ts';
import type { Ending, Segment, Then } from './playPlan.ts';
import { SPEEDS } from './speedChoice.ts';
import { typedFrom } from './speedKeys.ts';
import { inMiddle, type SlideKey, type ToolKey } from './toolKeys.ts';

/** The fewest of two keys from place `from` to place `to` of a ring of `size`, the second on a tie; [] when there. */
function ringPath<K>(from: number, to: number, size: number, back: K, on: K): K[] {
  if (from < 0 || to < 0 || from === to) return [];
  const forward = (to - from + size) % size;
  const backward = size - forward;
  return forward <= backward ? Array.from({ length: forward }, () => on) : Array.from({ length: backward }, () => back);
}

/** The fewest Left or Right presses from one button to another, round the ends where that is shorter; [] when there. */
export function toolPath(from: ButtonName, to: ButtonName): ('left' | 'right')[] {
  return ringPath<'left' | 'right'>(BUTTONS.indexOf(from), BUTTONS.indexOf(to), BUTTONS.length, 'left', 'right');
}

/** The fewest Up or Down presses from one speed to another in the open list, round the ends where that is shorter; down on a tie; [] when there. */
export function litPath(from: string, to: string): ('up' | 'down')[] {
  return ringPath<'up' | 'down'>(SPEEDS.indexOf(from), SPEEDS.indexOf(to), SPEEDS.length, 'up', 'down');
}

/** A key the generator presses: one of TOOL_KEYS, or a digit. */
export type Key = ToolKey | `digit:${number}`;

/** A visit to Speed: to be opened by a key (or a digit typed instead), `left` keys in the open list, then on to `target` to choose it by `by`. */
export type SpeedVisit =
  | { status: 'opening'; left: number }
  | { status: 'looking'; left: number }
  | { status: 'choosing'; by: 'enter' | 'space'; target: string };

export type Act =
  /** A key on a stop. */
  | { type: 'key'; stop: Stop; key: Key }
  /** Leave the page alone for `ms`. */
  | { type: 'hold'; ms: number }
  /** `left` moves on the toolbar, each to a button chosen when it comes up (`target`), pressed by Enter or Space. */
  | { type: 'tools'; left: number; target: ButtonName | null }
  /** `left` keys on the toolbar with no run on the stages: arrows, Home, End and dead keys. */
  | { type: 'idleTools'; left: number }
  /** `left` keys on the slider. */
  | { type: 'slider'; left: number }
  | { type: 'speed'; visit: SpeedVisit }
  /** To a button and press it. */
  | { type: 'press'; name: ButtonName }
  /** PageUp on the slider until it is near the end. */
  | { type: 'nearEnd' }
  /** Next until the end, or Play and wait for it. */
  | { type: 'untilEnd'; by: 'next' | 'play' }
  /** A slow speed to 1× by typing 1 on Speed. */
  | { type: 'raise' }
  /** Play or Pause, unless it plays (or rests) already. */
  | { type: 'setPlaying'; playing: boolean }
  /** Chosen when they come up: the try's ending, what follows a replay, a swap by keys, the next crumb. */
  | { type: 'end' }
  | { type: 'then' }
  | { type: 'swap' }
  | { type: 'nextCrumb' };

/** How a lap stops on the way: moves on the toolbar, keys on the slider (0 when it is no stop; `playSlider`: playing), and a visit to Speed with keys in its list. */
export type Lap = { tools: number; slider: number; playSlider: boolean; speed: boolean; listKeys: number };

const speedVisit = (left: number): Act => ({ type: 'speed', visit: { status: 'opening', left } });

/** The acts of a lap. */
export const lapActs = (lap: Lap): Act[] => [
  { type: 'tools', left: lap.tools, target: null },
  ...(lap.slider > 0 && lap.playSlider ? [{ type: 'setPlaying', playing: true } as const] : []),
  ...(lap.slider > 0 ? [{ type: 'slider', left: lap.slider } as const] : []),
  ...(lap.speed ? [speedVisit(lap.listKeys)] : []),
];

/** What a segment is planned from: whether the idle toolbar and Speed are visited (with keys on each), a swap made, the replay rested, the lap, and Run's key. */
export type SegmentAt = { idle: boolean; swap: boolean; rest: boolean; lap: Lap; idleKeys: number; runKey: 'enter' | 'space' };

/** The acts of a segment, the ending and what follows a replay chosen when they come up. */
export function segmentActs(segment: Segment, at: SegmentAt): Act[] {
  switch (segment.kind) {
    case 'before': {
      const idle: Act[] = at.idle ? [{ type: 'idleTools', left: at.idleKeys }, speedVisit(at.lap.listKeys)] : [];
      return [...idle, ...(at.swap ? [{ type: 'swap' } as const] : []), { type: 'key', stop: 'run', key: at.runKey }];
    }
    case 'try':
      return [...lapActs(at.lap), { type: 'end' }];
    case 'replay':
      return [...(at.rest ? [{ type: 'hold', ms: 2000 } as const] : []), ...lapActs(at.lap), { type: 'then' }];
    default:
      return segment.kind satisfies never;
  }
}

/** The acts that end a try: Skip by key, Skip to the end or the slider's End (from playing or paused as `playing` says, else as it is), or near the end then Next or Play until the end (raising a slow speed first). */
export function endingActs(ending: Ending, at: { slow: boolean; playing: boolean | null; skipKey: 'enter' | 'space' }): Act[] {
  const { slow, skipKey } = at;
  const from: Act[] = at.playing === null ? [] : [{ type: 'setPlaying', playing: at.playing }];
  const raise: Act[] = slow ? [{ type: 'raise' }] : [];
  switch (ending) {
    case 'gameSkip':
      return [{ type: 'key', stop: 'skip', key: skipKey }];
    case 'toolbarEnd':
      return [...from, { type: 'press', name: 'end' }];
    case 'dragEnd':
      return [...from, { type: 'key', stop: 'slider', key: 'end' }];
    case 'nearNext':
      return [{ type: 'nearEnd' }, ...raise, { type: 'untilEnd', by: 'next' }];
    case 'nearPlay':
      return [{ type: 'nearEnd' }, ...raise, { type: 'untilEnd', by: 'play' }];
    default:
      return ending satisfies never;
  }
}

/** The acts after a replay. */
export function thenActs(then: Then, runKey: 'enter' | 'space'): Act[] {
  const run: Act = { type: 'key', stop: 'run', key: runKey };
  switch (then) {
    case 'swap':
      return [{ type: 'swap' }];
    case 'run':
      return [run];
    case 'runPlaying':
      return [{ type: 'setPlaying', playing: true }, run];
    case 'nextCrumb':
      return [{ type: 'nextCrumb' }];
    default:
      return then satisfies never;
  }
}

/** How often a word of the trace came up in this run; weighted options. */
export type Times = (word: string) => number;
export type Options<T> = [number, T][];
/** What each thing still owed adds to a weight of 1. */
const OWED = 8;
const owed = (times: Times, ...words: string[]): number => OWED * words.filter((word) => times(word) === 0).length;

/** Where a toolbar or slider key is used from. */
export type KeyAt = {
  from: 'playing' | 'paused' | 'complete';
  stages: Stages;
  phase: Phase;
  /** Paused at the very start of a step. */
  exact: boolean;
  slider: number;
  /** Next with one stage at a slow speed may take longer than the toolbar is given. */
  slowNext: boolean;
  /** Previous step may be used at the end (not on bubble: B52). */
  backAtEnd: boolean;
};

/** The buttons a move may go to, those whose words are owed weighing most. Skip to the end ends a try, so in one it is only an ending. */
export function buttonOptions(times: Times, at: KeyAt): Options<ButtonName> {
  const can = (name: ButtonName): boolean => {
    switch (name) {
      case 'play':
        return at.from !== 'playing' || at.slider <= 85;
      case 'next':
        return !at.slowNext;
      case 'back':
        return at.from !== 'complete' || at.backAtEnd;
      case 'end':
        return at.phase !== 'try';
      case 'start':
        return true;
      default:
        return name satisfies never;
    }
  };
  // While a move from playing or the end is owed, so is getting there.
  const owesFrom = (from: KeyAt['from']): boolean =>
    [...BUTTONS, 'slide'].some((control) => times(useWords(control, from, at.stages, at.phase, true)[0]) === 0);
  const leadsOn = (name: ButtonName): boolean =>
    (name === 'play' && at.from !== 'playing' && owesFrom('playing')) || (name === 'end' && at.from !== 'complete' && at.phase !== 'try' && owesFrom('complete'));
  // Skip to the end is a move in a replay alone, and the end is reached seldom, so what they owe weighs twice.
  const twice = (name: ButtonName): number => (name === 'end' || at.from === 'complete' ? 2 : 1);
  return BUTTONS.filter(can).map((name): [number, ButtonName] =>
    [1 + twice(name) * owed(times, ...useWords(name, at.from, at.stages, at.phase, at.exact)) + (leadsOn(name) ? OWED : 0), name]);
}

/** Keys on the idle toolbar (no run on the stages): moves, Escape, and Enter, Space or Up, which do nothing. */
export function idleOptions(times: Times, named: boolean): Options<ToolKey> {
  const keys: ToolKey[] = ['left', 'right', 'home', 'end'];
  return [
    ...keys.map((key): [number, ToolKey] => [2 + owed(times, `tool:${key}`), key]),
    [1 + (named ? owed(times, 'hideName') : 0), 'escape'],
    ...([...DEAD_TOOL, 'enter', 'space'] as const).map((key): [number, ToolKey] => [1 + owed(times, `deadTool:${key}`), key]),
  ];
}

/** The keys that do nothing on the toolbar, also with a run; on the slider; on the closed Speed menu; and in its open list. */
export const DEAD_TOOL = ['up', 'down', 'pageUp', 'pageDown'] as const;
export const DEAD_SLIDE = ['enter', 'space', 'escape'] as const;
const PAST_END: readonly SlideKey[] = ['right', 'pageUp', 'end'];
const DEAD_SPEED = ['left', 'right', 'pageUp', 'pageDown', 'escape'] as const;
const DEAD_LIST = ['left', 'right'] as const;
/** Those of `keys` never pressed, by their word. */
export const owedKeys = <K extends ToolKey>(times: Times, word: string, keys: readonly K[]): K[] => keys.filter((key) => times(`${word}:${key}`) === 0);

/** The way to a button from `stop`: the next arrow, or Home or End to the first or last; those whose words are owed weigh most. */
export function wayOptions(times: Times, stop: ButtonName, to: ButtonName): Options<'left' | 'right' | 'home' | 'end'> {
  const arrow = toolPath(stop, to).at(0);
  if (arrow === undefined) return [];
  const wraps = (arrow === 'left' && stop === 'start') || (arrow === 'right' && stop === 'end');
  const jump = to === 'start' ? 'home' : to === 'end' ? 'end' : null;
  return [
    [2 + owed(times, `tool:${arrow}`) + (wraps ? owed(times, 'toolWrap') : 0), arrow],
    ...(jump === null ? [] : [[1 + owed(times, `tool:${jump}`), jump] as [number, 'home' | 'end']]),
  ];
}

/** Keys on the slider that may be pressed, with Enter, Space and Escape (dead there): in a try none that may reach the end; while playing, down only from 1 or more. */
export function slideOptions(times: Times, at: KeyAt): Options<SlideKey | (typeof DEAD_SLIDE)[number]> {
  const fromWords = useWords('slide', at.from, at.stages, at.phase, true);
  const top = at.phase === 'try' ? (at.from === 'playing' ? 80 : 89) : 101;
  const can = (key: SlideKey): boolean => {
    const down = key === 'left' || key === 'down' || key === 'pageDown' || key === 'home';
    if (down) return at.from !== 'playing' || at.slider >= 1;
    // Paused just short of the end the slider may show 100 already.
    if (at.from === 'complete') return true;
    if (at.slider > 99.9) return false;
    if (key === 'end') return at.phase !== 'try';
    return at.slider + (key === 'pageUp' ? 10 : 0.5) < top;
  };
  const middle = (key: SlideKey) => ((key === 'pageUp' || key === 'pageDown') && inMiddle(at.slider) ? Array.from({ length: 2 }, () => `slide:${key}:${at.from === 'playing' ? 'playing' : 'paused'}`) : []);
  const keys: SlideKey[] = ['left', 'right', 'up', 'down', 'pageUp', 'pageDown', 'home', 'end'];
  // At the end one of the keys that go no further is owed.
  const stuck = at.from === 'complete' && PAST_END.every((key) => times(`deadSlide:${key}`) === 0);
  const past = (key: SlideKey) => (stuck && PAST_END.includes(key) ? OWED : 0);
  return [
    ...keys.filter(can).map((key): [number, SlideKey] => [1 + owed(times, `slide:${key}`, ...fromWords, ...middle(key)) + past(key), key]),
    ...DEAD_SLIDE.map((key): [number, (typeof DEAD_SLIDE)[number]] => [1 + owed(times, `deadSlide:${key}`), key]),
  ];
}

/** Whether a key opens the closed Speed menu. */
export const opensSpeed = (key: Key): boolean => key === 'enter' || key === 'space' || key === 'up' || key === 'down' || key === 'home' || key === 'end';

/** The keys on the closed Speed menu: open it, type a digit that chooses another speed, or a dead key. */
export function closedOptions(times: Times, speed: string): Options<Key> {
  const opens: ToolKey[] = ['enter', 'space', 'up', 'down', 'home', 'end'];
  return [
    ...opens.map((key): [number, Key] => [3 + owed(times, `open:${key}`), key]),
    ...digitsFor(speed, true).map((digit): [number, Key] => [1 + owed(times, `typed:${digit.slice(6)}`), digit]),
    // A dead key leaves the visit to go on, so those owed come first.
    ...DEAD_SPEED.map((key): [number, Key] => [1 + 5 * owed(times, `deadSpeed:${key}`), key]),
  ];
}

/** The keys in the open list before it closes: light another speed, a dead key, or as the visit's `last` a digit (each needs a wait, and the open list covers the controls: two would hold it too long). */
export function openOptions(times: Times, lit: string, last: boolean): Options<Key> {
  const at = SPEEDS.indexOf(lit);
  const moves: ToolKey[] = ['up', 'down', 'pageUp', 'pageDown', 'home', 'end'];
  const wraps = (key: ToolKey) => (key === 'up' && at === 0) || (key === 'down' && at === SPEEDS.length - 1);
  return [
    ...moves.map((key): [number, Key] => [2 + owed(times, `lit:${key}`) + (wraps(key) ? owed(times, 'litWrap') : 0), key]),
    ...(last ? digitsFor(lit, false) : []).map((digit): [number, Key] => [1 + owed(times, 'lit:typed'), digit]),
    ...DEAD_LIST.map((key): [number, Key] => [1 + owed(times, `deadList:${key}`), key]),
  ];
}

/** How the open list is closed: Enter or Space (on a speed to choose), Escape or Tab. */
export const closeOptions = (times: Times): Options<'enter' | 'space' | 'escape' | 'tab'> =>
  (['enter', 'space', 'escape', 'tab'] as const).map((key) => [(key === 'enter' || key === 'space' ? 3 : 1) + owed(times, `close:${key}`), key]);

/** The speed Enter or Space chooses: one at least 1× most often, another than the one chosen while newSpeed is owed. */
export function targetOptions(times: Times, speed: string): Options<string> {
  return SPEEDS.map((label): [number, string] => [(parseFloat(label) >= 1 ? 3 : 1) + (label !== speed ? owed(times, 'newSpeed') : 0), label]);
}

/** The digits that change the speed from `from`; on the closed menu, where one chooses at once, not 0, which makes it slow. */
function digitsFor(from: string, closed: boolean): Key[] {
  const digits = closed ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5];
  return digits.filter((digit) => {
    const to = typedFrom(from, String(digit));
    return to !== null && to !== from;
  }).map((digit): Key => `digit:${digit}`);
}
