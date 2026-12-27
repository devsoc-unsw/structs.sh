// What the header keys spec's generator (headerKeyActions.ts) does, as acts
// for playPlan.ts's reducer, and the pure policies it chooses keys by
// (3a.7d). A game is played one segment at a time (playPlan.ts, segmentOf),
// by keys only. Before a try: dead keys on Go back and the home link now and
// then, About used (a Tab onto it opens it, then one to three of Enter,
// Space, Escape and an arrow, so the next Tab takes it off, open or not),
// the theme by Enter or Space (now and then twice, now and then a dead key
// there), a drawing moved by one or two camera keys and then the theme with
// it moved, and before the first Run now and then a way out and back to the
// same game; then Run. While the try runs: the same with the run playing and
// left to play a little after a switch, then Skip, or in the first try now
// and then a way out (then it starts over). Once over: the same, then Share
// by Enter or Space one to five times, dead keys on it, now and then a way
// out and back to the same game (up to three times while words of a finished
// game are owed); then the next crumb. Each act names its stop; the generator Tabs
// there first. Those whose words (headerKeyWords.ts) are still owed weigh
// most. Pure but for the random choices it is given; it registers no
// extractor.
import { CAMERA_KEYS } from './cameraKeys.ts';
import type { Act, Options, Times } from './cameraPlan.ts';
import type { Time } from './cameraWords.ts';
import type { Stop } from './focusWatch.ts';
import { themeWord, type Moment } from './headerPlan.ts';
import { ABOUT_WORDS, deadWord, leaveAtWord, SHARE_WORDS, themeMovedWord, turnWord, WAY_WORDS, WAYS, type DeadKey, type LeaveMoment } from './headerKeyWords.ts';
import { KEYS } from './keyEvents.ts';
import type { Way } from './leaveWatch.ts';
import type { Stages } from './playbackWatch.ts';
import type { Segment } from './playPlan.ts';
import { CLIPBOARD_MODES, type ClipboardMode, type ShareWatch } from './shareWatch.ts';

type Weigh = <T>(options: Options<T>) => T | null;

/** What each word still owed adds to a weight. */
const OWED = 8;
const owes = (times: Times, word: string): boolean => times(word) === 0;
const owedOf = (times: Times, words: readonly string[]): number => words.filter((word) => owes(times, word)).length;

/** The acts of this spec's own, beside the drawing keys spec's (cameraPlan.ts). */
export type OwnAct =
  /** Enter or Space on the theme toggle; where the stages may rest, held until they have (at most 1.5s). */
  | { type: 'theme'; code: number }
  /** `left` camera keys that move a drawing; dropped on one with nothing to move. */
  | { type: 'nudge'; drawing: number; left: number }
  /** Enter or Space on Share; `standIn`: first a stand-in of the mode owed (`owed`), a new one (`new`), or none (`done`). */
  | { type: 'share'; code: number; standIn: 'owed' | 'new' | 'done' }
  /** A dead key on Share, first with a stand-in in place that a Share would show on. */
  | { type: 'deadShare'; code: number }
  /** A way out by key; `back`: come back to the same game as it is, else start over first. */
  | { type: 'leave'; by: Way; code: number; back: boolean };
export type HeaderAct = Act | OwnAct;

/** Whether an act is one of this spec's own. */
export const isOwn = (act: HeaderAct): act is OwnAct => act.type === 'theme' || act.type === 'nudge' || act.type === 'share' || act.type === 'deadShare' || act.type === 'leave';

/** The stop an act of this spec's own is done on. */
export function ownStopOf(act: OwnAct): Stop {
  switch (act.type) {
    case 'theme':
      return 'theme';
    case 'nudge':
      return `drawing:${act.drawing}`;
    case 'share':
    case 'deadShare':
      return 'share';
    case 'leave':
      return act.by;
    default:
      return act satisfies never;
  }
}

/** The camera keys a nudge presses: any that moves a drawing, not `0`. */
export const NUDGE_KEYS: readonly number[] = [CAMERA_KEYS.zoomIn, CAMERA_KEYS.zoomOut, CAMERA_KEYS.up, CAMERA_KEYS.left, CAMERA_KEYS.down, CAMERA_KEYS.right];

/** What a segment's acts are chosen from: the game, the words so far and the random choices. */
export type PlanAt = {
  drawings: number;
  stages: Stages;
  /** The crumb has a date, so it comes back over once over. */
  dated: boolean;
  /** How often this game came back by a way out. */
  backs: number;
  /** The page is the first of its history (index 0), where Go back adds an entry instead. */
  first: boolean;
  times: Times;
  chance: (p: number) => boolean;
  weigh: Weigh;
};

const DEAD_CODES: Readonly<Record<DeadKey, readonly number[]>> = { escape: [KEYS.escape], arrow: [KEYS.left, KEYS.right], space: [KEYS.space] };
const codeOf = (at: PlanAt, key: DeadKey): number => at.weigh(DEAD_CODES[key].map((code): [number, number] => [1, code])) ?? DEAD_CODES[key][0];
const enterOrSpace = (at: PlanAt, word: (key: 'enter' | 'space') => string): number =>
  at.weigh<number>([[1 + (owes(at.times, word('enter')) ? OWED : 0), KEYS.enter], [1 + (owes(at.times, word('space')) ? OWED : 0), KEYS.space]]) ?? KEYS.enter;

/** Dead keys on Go back and the home link: those owed, or now and then one. */
function deadHeader(at: PlanAt, p: number): Act[] {
  const dead: [Stop, DeadKey][] = [['goBack', 'escape'], ['goBack', 'arrow'], ['home', 'space'], ['home', 'escape'], ['home', 'arrow']];
  const owed = dead.filter(([stop, key]) => owes(at.times, deadWord(stop, key))).slice(0, 2);
  const chosen = owed.length > 0 ? owed : at.chance(p) ? [at.weigh(dead.map((pair): [number, [Stop, DeadKey]] => [1, pair])) ?? dead[0]] : [];
  return chosen.map(([stop, key]): Act => ({ type: 'key', stop, code: codeOf(at, key) }));
}

/** About by keys: the Tab onto it opens it, then one to three keys, each chosen by the words it would bring with About as the keys before left it. */
function aboutUse(at: PlanAt, p: number): Act[] {
  if (owedOf(at.times, ABOUT_WORDS) === 0 && !at.chance(p)) return [];
  const count = at.weigh([[3, 1], [2, 2], [1, 3]]) ?? 1;
  let open = true;
  const acts: Act[] = [];
  for (let i = 0; i < count; i++) {
    const keys: [string[], number, boolean][] = [
      [['key:about:enter', open ? 'about:closes' : 'about:opens'], KEYS.enter, !open],
      [['key:about:space', open ? 'about:closes' : 'about:opens'], KEYS.space, !open],
      [[open ? 'about:escape' : deadWord('about', 'escape')], KEYS.escape, false],
      [[deadWord('about', 'arrow')], codeOf(at, 'arrow'), open],
    ];
    const [code, next] = at.weigh(keys.map(([words, key, after]): [number, [number, boolean]] => [1 + OWED * owedOf(at.times, words), [key, after]])) ?? [KEYS.escape, false];
    acts.push({ type: 'key', stop: 'about', code });
    open = next;
  }
  // Left open, the next Tab takes it off open: now and then a Tab at once, while that is owed.
  if (open && owes(at.times, 'about:tabOff')) acts.push({ type: 'key', stop: 'about', code: KEYS.tab });
  return acts;
}

/** The theme by Enter or Space: while owed in this moment, or now and then; now and then twice, and a dead key there. */
function themeUse(at: PlanAt, moment: Moment, p: number): HeaderAct[] {
  const words = [themeWord(moment, at.stages), 'key:theme:enter', 'key:theme:space'];
  if (owedOf(at.times, words) === 0 && !at.chance(p)) return [];
  const press = (): HeaderAct => ({ type: 'theme', code: enterOrSpace(at, (key) => `key:theme:${key}`) });
  const deadOwed = (['escape', 'arrow'] as const).filter((key) => owes(at.times, deadWord('theme', key)));
  const dead = deadOwed.length > 0 || at.chance(0.15) ? [{ type: 'key', stop: 'theme', code: codeOf(at, deadOwed[0] ?? 'escape') } as const] : [];
  return [press(), ...(at.chance(0.2) ? [press()] : []), ...dead];
}

/** A drawing moved by one or two camera keys, then the theme with it moved: while owed at this time, or now and then. */
function movedTheme(at: PlanAt, time: Time, p: number): HeaderAct[] {
  if (at.drawings === 0 || (!owes(at.times, themeMovedWord(time)) && !at.chance(p))) return [];
  const drawing = at.drawings === 2 && at.chance(0.5) ? 1 : 0;
  return [{ type: 'nudge', drawing, left: at.chance(0.5) ? 2 : 1 }, { type: 'theme', code: enterOrSpace(at, (key) => `key:theme:${key}`) }];
}

/** Whether only Go back will do: from the first page of the history, while that is owed, as little leads back there. */
const owesFirst = (times: Times, first: boolean): boolean => first && owes(times, 'left:goBack:push');

/** The way out to take at this moment: Go back from the history's first page while owed, else one still owed at the moment weighs most. */
export const wayFor = (times: Times, weigh: Weigh, moment: LeaveMoment | null, first: boolean): Way =>
  owesFirst(times, first) ? 'goBack' : weigh(WAYS.map((way): [number, Way] => [(way === 'goBack' ? 2 : 1) + (moment !== null && owes(times, leaveAtWord(way, moment)) ? 2 * OWED : 0), way])) ?? 'goBack';

/** A way out by key: Go back by Enter or Space, or the home link by Enter, those owed (at this moment too) weighing most. */
function wayOut(at: PlanAt, moment: LeaveMoment, back: boolean): HeaderAct {
  const here = (way: Way): number => (owes(at.times, leaveAtWord(way, moment)) ? 2 * OWED : 0);
  const options: [number, [Way, number]][] = [
    [1 + here('goBack') + (owes(at.times, 'key:goBack:enter') ? OWED : 0) + (owes(at.times, 'left:goBack:back') ? OWED : 0), ['goBack', KEYS.enter]],
    [1 + here('goBack') + (owes(at.times, 'key:goBack:space') ? OWED : 0), ['goBack', KEYS.space]],
    [1 + here('home') + (owes(at.times, 'key:home:enter') || owes(at.times, 'left:home') ? OWED : 0), ['home', KEYS.enter]],
  ];
  const [by, code] = at.weigh(options.filter(([, [way]]) => way === 'goBack' || !owesFirst(at.times, at.first))) ?? ['goBack', KEYS.enter];
  return { type: 'leave', by, code, back };
}

/** Whether to leave now: while a way out at this moment, or a word it brings, is owed `owedP`, else `p`. */
const leavesNow = (at: PlanAt, moment: LeaveMoment, words: readonly string[], owedP: number, p: number): boolean =>
  at.backs === 0 && at.chance(owedOf(at.times, [...WAYS.map((way) => leaveAtWord(way, moment)), ...words]) > 0 ? owedP : p);

/** The words only a finished game brings (but the theme's on both kinds of stages). */
const OVER_WORDS: readonly string[] = [...SHARE_WORDS, 'came:over', ...WAYS.map((way) => leaveAtWord(way, 'over')), themeMovedWord('over')];
/** How often a finished dated game is come back to while Share's turns after no note, or a way out there, are owed. */
const MOST_BACKS = 3;

/** Whether to leave a finished dated game and come back to it: the note is gone then, so each time brings another turn after none. */
const backToOver = (at: PlanAt): boolean =>
  at.dated && at.backs < MOST_BACKS && (owedOf(at.times, ['came:over', ...WAYS.map((way) => leaveAtWord(way, 'over'))]) > 0 || owedTurns(at.times, 'quiet') > 0);

/** Share by Enter or Space one to three times (five while a turn of the note is owed), the first with a stand-in of the mode owed, now and then a new one; dead keys on it. */
function shareUse(at: PlanAt): HeaderAct[] {
  const count = turnsOwed(at.times) ? 5 : at.weigh([[3, 1], [2, 2], [1, 3]]) ?? 1;
  const shares = Array.from({ length: count }, (_, i): HeaderAct => ({
    type: 'share', code: enterOrSpace(at, (key) => `key:share:${key}`), standIn: i === 0 ? 'owed' : at.chance(0.4) ? 'new' : 'owed',
  }));
  const dead = (['escape', 'arrow'] as const).filter((key) => owes(at.times, deadWord('share', key)) || at.chance(0.15));
  return [...shares, ...dead.map((key): HeaderAct => ({ type: 'deadShare', code: codeOf(at, key) }))];
}

/** How long a run is left to play after a switch, in ms. */
const HOLDS: Options<number> = [[2, 800], [1, 1500]];

/**
 * The acts of a segment the page now shows (`over`: the game is over). While
 * a word only a finished game brings is owed, and in a game come back to,
 * nothing is turned to now and then, only what is owed (a second theme press
 * and a dead key beside a theme or Share press aside): on a slow machine a run
 * of the spec finishes only a few games.
 */
export function headerSegmentActs(segment: Segment, over: boolean, at: PlanAt): HeaderAct[] {
  const spare = at.backs === 0 && owedOf(at.times, OVER_WORDS) === 0;
  const now = (p: number): number => (spare ? p : 0);
  switch (segment.kind) {
    case 'before':
    case 'replay': {
      if (over) {
        const out = backToOver(at) || leavesNow(at, 'over', [], 0.7, now(0.2));
        return [
          ...deadHeader(at, now(0.1)), ...aboutUse(at, now(0.2)), ...themeUse(at, 'over', now(0.4)), ...movedTheme(at, 'over', now(0.25)),
          ...shareUse(at), out ? wayOut(at, 'over', true) : { type: 'next' },
        ];
      }
      const first = segment.kind === 'before';
      const out = first && leavesNow(at, 'ready', ['came:fresh', ...WAY_WORDS], 0.5, now(0.12));
      return [
        ...deadHeader(at, now(0.2)), ...aboutUse(at, now(0.3)), ...themeUse(at, first ? 'before' : 'complete', now(0.4)), ...movedTheme(at, 'idle', now(0.25)),
        out ? wayOut(at, 'ready', true) : { type: 'run' },
      ];
    }
    case 'try': {
      // A way out gives the game up: only in its first try, and at once.
      if (segment.k === 0 && leavesNow(at, 'run', [], 0.6, now(0.1))) return [wayOut(at, 'run', false)];
      const moved = movedTheme(at, 'run', now(0.3));
      const theme = moved.length > 0 ? moved : themeUse(at, 'playing', now(0.5));
      return [
        ...deadHeader(at, now(0.1)), ...aboutUse(at, now(0.2)), ...theme,
        ...(theme.length > 0 ? [{ type: 'hold', ms: at.weigh(HOLDS) ?? 800 } as const] : []),
        { type: 'skip' },
      ];
    }
    default:
      return segment.kind satisfies never;
  }
}

/** The note a Share with a stand-in of this mode leaves. */
const noteAfter = (mode: ClipboardMode): ShareWatch['status'] => (mode === 'copies' ? 'copied' : 'failed');
const owedTurns = (times: Times, note: ShareWatch['status']): number => CLIPBOARD_MODES.filter((mode) => owes(times, turnWord(note, mode))).length;

/**
 * The mode of the stand-in to share with next, after the note now: the one
 * whose turn (`turn:<note>><mode>`) is still owed, the more so when the note
 * it leaves has turns owed too; null when none is owed either way.
 */
export function owedStandIn(note: ShareWatch['status'], times: Times): ClipboardMode | null {
  const scored = CLIPBOARD_MODES.map((mode): [number, ClipboardMode] => [2 * Number(owes(times, turnWord(note, mode))) + owedTurns(times, noteAfter(mode)), mode]);
  const [score, mode] = scored.reduce((best, next) => (next[0] > best[0] ? next : best));
  return score > 0 ? mode : null;
}

/** Whether a Share still owes a turn of the note. */
export const turnsOwed = (times: Times): boolean => (['quiet', 'copied', 'failed'] as const).some((note) => owedTurns(times, note) > 0);
