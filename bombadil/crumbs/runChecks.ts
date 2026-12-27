// What /crumbs must show while the player swaps, runs and skips (3a.3), as pure
// checks of a run watch (runWatch.ts) against the page (runPage.ts):
// editorDifference the slots and the live line, stagesDifference the drawings,
// readouts and step caption, scoreDifference the try chips, Tries left, the
// buttons, Score, badge, reason and message. Each is null when the page is
// right, else the first difference in words. Labels and texts are written out
// here by hand, never imported from client/, so a change there is caught. Unit
// tested in Node.
import { readoutsAfter, type Tried } from './crumbScores.ts';
import { drawingsBefore, firstDifference, readoutsBefore, show, type Drawing, type SeenPlay } from './swapChecks.ts';
import { lockedSlots } from './swapWatch.ts';
import type { PlaybackWatch } from './playbackWatch.ts';
import { MOST_TRIES, type Board, type RunWatch } from './runWatch.ts';

/** A slot as the page shows it: its value, whether it has a lock icon, `disabled`, and aria-pressed. */
export type SeenRunSlot = { value: string; lockIcon: boolean; disabled: boolean; pressed: string | null };

/** The game as the page shows it while the player runs it. */
export type SeenRun = Omit<SeenPlay, 'slots'> & {
  slots: SeenRunSlot[];
  /** The step caption. */
  caption: string;
  /** The Goal reached badge, null when not shown. */
  badge: string | null;
  /** The Try result (why the last try missed), null when not shown. */
  miss: string | null;
  /** Every polite live message under the actions. */
  messages: string[];
};

const NO_STEPS = 'No steps yet';
const BADGE = 'Goal reached ⭐';
const GOAL_MESSAGE = 'Goal reached! Swap and run again to go higher.';
const NO_CHIP = '–';
/** Readouts the arrangement or the crumb fix, so a run never changes them. */
const FIXED_READOUTS = ['Out-of-order pairs', 'Increasing run', 'Target passes'];
const MARGIN = 'Margin';

/** `Step n of m` as numbers, null for any other text. */
export function stepOf(caption: string): { step: number; of: number } | null {
  const found = /^Step (\d+) of (\d+)$/.exec(caption);
  return found ? { step: Number(found[1]), of: Number(found[2]) } : null;
}

type Playing = Exclude<RunWatch, { status: 'away' | 'loading' }>;

/** The watch when a game is being played and the page shows one; null when there is nothing to compare; else the difference. */
function playing(watch: RunWatch, seen: SeenRun | null): [Playing, SeenRun] | string | null {
  switch (watch.status) {
    case 'away':
    case 'loading':
      return null;
    case 'ready':
    case 'running':
    case 'over':
      return seen === null ? `${watch.board.reply}'s crumb is being played, yet the page shows no game` : [watch, seen];
    default:
      return watch satisfies never;
  }
}

const rowsOf = <T>(what: string, got: readonly T[], want: readonly T[]): [string, unknown, unknown][] =>
  want.map((item, i): [string, unknown, unknown] => [`${what} ${i}`, got[i], item]);

/** Null when the slots and the live line show what the watch says, else the first difference. Null too while away or loading. */
export function editorDifference(watch: RunWatch, seen: SeenRun | null): string | null {
  const both = playing(watch, seen);
  if (both === null || typeof both === 'string') return both;
  const [game, page] = both;
  const { board } = game;
  const locked = lockedSlots(board.reply);
  const want = board.values.map((value, i): SeenRunSlot => {
    if (locked.includes(i)) return { value: String(value), lockIcon: true, disabled: true, pressed: null };
    if (game.status !== 'ready') return { value: String(value), lockIcon: false, disabled: true, pressed: 'false' };
    return { value: String(value), lockIcon: false, disabled: false, pressed: String(board.status === 'picked' && board.slot === i) };
  });
  return firstDifference([
    ['the number of slots', page.slots.length, want.length],
    ...rowsOf('slot', page.slots, want),
    ['the live line', page.announced, board.announced],
  ]);
}

const sortedLabels = (values: readonly number[]): string[] => [...values].sort((a, b) => a - b).map(String);

/** Why a readout seen part way through a run cannot be, or null. Fixed ones are final; the rest count up to it; Margin may be any whole number. */
function midRunReadout(label: string, value: string, final: string): string | null {
  if (FIXED_READOUTS.includes(label)) return value === final ? null : `${label} is ${show(value)} while running, not ${show(final)}`;
  if (label === MARGIN) return /^-?\d+$/.test(value) ? null : `${label} is ${show(value)} while running, not a whole number`;
  if (!/^\d+$/.test(value)) return `${label} is ${show(value)} while running, not a whole number`;
  return Number(value) <= Number(final) ? null : `${label} is ${value} while running, past its final ${final}`;
}

/** Why the stages part way through a run of the board cannot be, or null: the drawings' ids, the readouts and the caption. */
function runningStages(board: Board, page: SeenRun): string | null {
  const ids = drawingsBefore(board.reply, board.values).map((drawing) => drawing.id);
  const finals = readoutsAfter(board.reply, board.values);
  const shape = firstDifference([
    ['the drawings', page.drawings.map((drawing) => drawing.id), ids],
    ['the readouts', page.readouts.map((readout) => readout.label), finals.map((readout) => readout.label)],
  ]);
  if (shape !== null) return shape;
  for (const [i, { label, value }] of finals.entries()) {
    const wrong = midRunReadout(label, page.readouts[i].value, value);
    if (wrong !== null) return wrong;
  }
  const step = stepOf(page.caption);
  return step !== null && step.of > 0 && step.step <= step.of ? null : `the caption is ${show(page.caption)} while running, not a step of the run`;
}

/**
 * Null when the drawings, readouts and step caption are right for the moment,
 * else the first difference. Null too while away or loading. Once a try ended
 * the playback toolbar (3a.5, `playback`) may move its run: paused, playing or
 * landing anywhere in it, the stages are checked as for a run under way; idle,
 * as before any run; complete or without a watch, at the run's end.
 */
export function stagesDifference(watch: RunWatch, seen: SeenRun | null, playback?: PlaybackWatch): string | null {
  const both = playing(watch, seen);
  if (both === null || typeof both === 'string') return both;
  const [game, page] = both;
  const { reply, values } = game.board;
  if (game.status === 'running') return runningStages(game.board, page);
  const before = game.status === 'ready' && game.stages === 'before';
  const moving = playback?.status === 'paused' || playback?.status === 'playing' || playback?.status === 'landing';
  if (moving && !before) return runningStages(game.board, page);
  if (before || playback?.status === 'idle') {
    return firstDifference([
      ['the drawings', page.drawings, drawingsBefore(reply, values)],
      ['the readouts', page.readouts, readoutsBefore(reply, values)],
      ['the caption', page.caption, NO_STEPS],
    ]);
  }
  const drawings = drawingsBefore(reply, values).map((drawing): Drawing => ({ id: drawing.id, labels: sortedLabels(values) }));
  const differs = firstDifference([['the drawings', page.drawings, drawings], ['the readouts', page.readouts, readoutsAfter(reply, values)]]);
  if (differs !== null) return differs;
  const step = stepOf(page.caption);
  return step !== null && step.of > 0 && step.step === step.of ? null : `the caption is ${show(page.caption)} once the run ended, not its last step`;
}

/** The chip a try shows: its score (with a star at the goal), or a cross when it missed. */
export const chipOf = (tried: Tried): string => (tried.kind === 'missed' ? '✗' : `${tried.score}${tried.goal ? ' ⭐' : ''}`);

/** The chips: one per try, then while running the big readout's value now, then empty ones. */
function chipsOf(game: Playing, page: SeenRun): string[] {
  const live = game.status === 'running' ? [page.readouts.at(0)?.value ?? '(no readout)'] : [];
  const chips = [...game.tries.map(chipOf), ...live];
  return [...chips, ...Array.from({ length: Math.max(0, MOST_TRIES - chips.length) }, () => NO_CHIP)];
}

/** Null when the chips, Tries left, Run, Skip, Share, Score, badge, reason and message are right, else the first difference. Null too while away or loading. */
export function scoreDifference(watch: RunWatch, seen: SeenRun | null): string | null {
  const both = playing(watch, seen);
  if (both === null || typeof both === 'string') return both;
  const [game, page] = both;
  const counts = firstDifference([
    ['the try chips', page.chips, chipsOf(game, page)],
    ['Tries left', page.triesLeft, String(MOST_TRIES - game.tries.length)],
    ['Run', page.run, game.status === 'ready' ? 'on' : 'off'],
    ['Skip', page.skip, game.status === 'running' ? 'on' : 'off'],
  ]);
  if (counts !== null) return counts;
  // Once over, Share is there; the score card's last words are 3a.4's.
  if (game.status === 'over') return page.share === 'missing' ? 'Share is missing once the game is over' : null;
  const last = game.tries.at(-1);
  const reached = last?.kind === 'solved' && last.goal;
  return firstDifference([
    ['Share', page.share, 'missing'],
    ['the score', page.score, last?.kind === 'solved' ? String(last.score) : null],
    ['the badge', page.badge, reached ? BADGE : null],
    ['the reason', page.miss, game.status === 'ready' && last?.kind === 'missed' ? last.reason : null],
    ['the messages', page.messages, [game.status === 'ready' && reached ? GOAL_MESSAGE : '']],
  ]);
}
