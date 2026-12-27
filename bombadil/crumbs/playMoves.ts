// The moves the playback spec's generator (playActions.ts) makes on the
// toolbar, and the pure policies that choose them. What a control does may
// depend on when it is used, so the run owes each move in every place it can
// be made: from playing, paused (Previous step also from the middle of a
// step) and the end, with one stage and with two, and in a try, in the replay
// after it and once the game is over. The trace's words (`seen`) tell what was
// done; what is still owed weighs most, and while a move from playing or from
// the end is owed, so does getting there. Unit tested in Node; it registers no
// extractor.
import type { Stages } from './playbackWatch.ts';
import { SPEEDS } from './speedChoice.ts';

/** A move on the toolbar while a try runs, or in a replay. */
export type Move = 'pause' | 'next' | 'nextTwice' | 'back' | 'backAfterNext' | 'start' | 'click' | 'drag' | 'earlier' | 'play' | 'speed' | 'toEnd';
/** Where the toolbar rests or plays when a move is made. */
export type From = 'playing' | 'paused' | 'complete';
/** The part of the game a move is made in. */
export type Phase = 'try' | 'replay' | 'over';
/** Weighted options, for pickWeighted. */
export type Options<T> = [number, T][];
/** How often a word of the trace came up in this run. */
export type Seen = (word: string) => number;

/** What a use of the toolbar is called in the trace: Play is Pause while playing and Replay at the end. */
export const useOf = (control: string, from: From): string =>
  control !== 'play' ? control : from === 'playing' ? 'pause' : from === 'complete' ? 'replay' : 'play';
/** The trace's words for a use of the toolbar: by where it was made from and the stages, and by the part of the game. */
export const useWords = (control: string, from: From, stages: Stages, phase: Phase, exact: boolean): string[] => {
  const use = useOf(control, from);
  // Previous step does another thing from the middle of a step: it goes to its start, or a step further back just after it.
  const where = control === 'back' && from === 'paused' && !exact ? 'middle' : from;
  return [`${stages}:${use}:${where}`, `${use}@${phase}`];
};

/** The trace's word for Next step used twice in a row, or then Previous step. */
export const pairWord = (pair: 'nextTwice' | 'backAfterNext', stages: Stages): string => `${stages}:${pair}`;

/** The control each move uses; a move back to an earlier place and the pairs have words of their own. */
const CONTROL_OF: Readonly<Record<Exclude<Move, 'nextTwice' | 'backAfterNext' | 'earlier'>, string>> = {
  pause: 'play', play: 'play', next: 'next', back: 'back', start: 'start', toEnd: 'end', click: 'click', drag: 'thumbDrag', speed: 'speed',
};
const MOVES: readonly Move[] = ['pause', 'next', 'nextTwice', 'back', 'backAfterNext', 'start', 'click', 'drag', 'earlier', 'play', 'speed', 'toEnd'];

export type MoveAt = {
  from: From;
  stages: Stages;
  phase: Phase;
  /** Paused at the very start of a step, not in its middle. */
  exact: boolean;
  /** Pause just as playback ends would be Replay. */
  farFromEnd: boolean;
  /** Next with one stage at a slow speed may take longer than the toolbar is given. */
  slowNext: boolean;
  /** Whether Previous step may be used at the end (not on bubble: B52). */
  backAtEnd: boolean;
  /** Whether a slider place of this run was kept, to go back to. */
  kept: boolean;
  /** On a phone: at the top of the page the toolbar lies below the window (playReach.ts). */
  below: boolean;
};

/** Whether a move can be made here: Skip to the end only in a replay, where it ends no try. */
function canMake(move: Move, at: MoveAt): boolean {
  switch (move) {
    case 'pause':
      return at.from === 'playing' && at.farFromEnd;
    case 'play':
      return at.from !== 'playing';
    case 'next':
      return !at.slowNext;
    case 'nextTwice':
    case 'backAfterNext':
      return !at.slowNext && at.from !== 'complete';
    case 'back':
      return at.from !== 'complete' || at.backAtEnd;
    case 'earlier':
      return at.kept;
    case 'toEnd':
      return at.phase !== 'try';
    case 'start':
    case 'click':
    case 'drag':
    case 'speed':
      return true;
    default:
      return move satisfies never;
  }
}

/** The words a move made here would bring. */
function wordsOf(move: Move, at: MoveAt): string[] {
  if (move === 'nextTwice' || move === 'backAfterNext') return [pairWord(move, at.stages)];
  return move === 'earlier' ? ['seenAgain:slides'] : useWords(CONTROL_OF[move], at.from, at.stages, at.phase, at.exact);
}

/** Whether some move from there, with these stages, was not made yet in the run. */
const owesFrom = (from: From, at: MoveAt, seen: Seen): boolean => {
  const there: MoveAt = { ...at, from, farFromEnd: true };
  return MOVES.some((move) => canMake(move, there) && wordsOf(move, there).some((word) => seen(word) === 0));
};

/** The trace's word for a move whose control was scrolled to first (phoneReader.ts). */
function reachedWord(move: Move): string {
  switch (move) {
    case 'click':
    case 'drag':
    case 'earlier':
      return 'reached:slider';
    case 'speed':
      return 'reached:speed';
    case 'pause':
    case 'next':
    case 'nextTwice':
    case 'back':
    case 'backAfterNext':
    case 'start':
    case 'play':
    case 'toEnd':
      return 'reached:toolbar';
    default:
      return move satisfies never;
  }
}
/** How often a move is made from the top of the page though its control was scrolled to before. */
const AWAY_AGAIN = 0.15;
/** Whether to scroll the toolbar off screen before a move, where it can be (`below`: at the top of the page it lies below the window): always until its control was scrolled to. */
export const goesAway = (move: Move, below: boolean, seen: Seen, chance: number): boolean => below && (seen(reachedWord(move)) === 0 || chance < AWAY_AGAIN);

/** What each thing still owed adds to a move's weight of 1. */
const OWED = 8;
/** A new speed's weight while fewer than four were chosen, and then until all were. */
const FIRST_SPEEDS = 30;
const MORE_SPEEDS = 12;

/** The moves to choose from here, those still owed weighing most (see the top). */
export function moveOptions(seen: Seen, at: MoveAt): Options<Move> {
  const speeds = SPEEDS.filter((speed) => seen(`speed:${speed}`) > 0).length;
  const playingOwed = at.from !== 'playing' && owesFrom('playing', at, seen);
  const endOwed = at.from !== 'complete' && at.phase !== 'try' && owesFrom('complete', at, seen);
  return MOVES.filter((move) => canMake(move, at)).map((move): [number, Move] => {
    const owed = wordsOf(move, at).filter((word) => seen(word) === 0).length;
    const leadsOn = (move === 'play' && playingOwed) || (move === 'toEnd' && endOwed) || (at.below && seen(reachedWord(move)) === 0);
    const weight = 1 + OWED * (owed + (leadsOn ? 1 : 0));
    if (move !== 'speed') return [weight, move];
    return [Math.max(weight, speeds < 4 ? FIRST_SPEEDS : speeds < SPEEDS.length ? MORE_SPEEDS : 1), move];
  });
}

const valueOf = (label: string): number => parseFloat(label);
/**
 * The next speed: one not chosen yet in the run first. Until two stretches of
 * one run at speeds at least 2 times apart were measured (`apart`), only a
 * speed 2 times away from the speed now; with `atLeast`, none below it.
 */
export function speedOptions(now: string, chosen: Seen, apart: boolean, atLeast = 0): Options<string> {
  const far = (speed: string) => {
    const ratio = valueOf(speed) / valueOf(now);
    return ratio >= 2 || ratio <= 0.5;
  };
  const fits = SPEEDS.filter((speed) => speed !== now && valueOf(speed) >= atLeast && (apart || far(speed)));
  const least = Math.min(...fits.map(chosen));
  return fits.map((speed): [number, string] => [chosen(speed) === least ? 6 : 1, speed]);
}

/** How many moves a try and a replay make, fewer weighing more so a run sees many tries. */
export const TRY_MOVES: Options<number> = [[4, 3], [3, 4], [2, 5], [1, 6], [1, 7], [1, 8]];
export const REPLAY_MOVES: Options<number> = [[3, 3], [3, 4], [2, 5], [1, 6]];

/** The two-stage crumb whose toolbar lies below a phone's window at the top of the page. */
const BELOW_REPLY = 'upset';
/** Of these replies, on a phone only the one whose toolbar must be scrolled to, while it was not played. */
export const belowFirst = (replies: readonly string[], phone: boolean, seen: Seen): readonly string[] =>
  phone && replies.includes(BELOW_REPLY) && seen(`reply:${BELOW_REPLY}`) === 0 ? [BELOW_REPLY] : replies;

/** Of these replies, those with the number of stages (`stagesOf`) played least so far, so a run soon has seen both. */
export function leastStages(replies: readonly string[], stagesOf: (reply: string) => Stages, seen: Seen): string[] {
  const games = (stages: Stages) => replies.filter((reply) => stagesOf(reply) === stages).reduce((sum, reply) => sum + seen(`reply:${reply}`), 0);
  const least = Math.min(games('one'), games('two'));
  return replies.filter((reply) => games(stagesOf(reply)) === least);
}
