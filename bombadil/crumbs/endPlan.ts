// What the ending spec's generator (endActions.ts) is doing, as a pure
// reducer, and the pure policies it chooses by. The plan sets the day
// (chooseReply, or forgetDays to start the days over) and asks for it by
// Reload or by leaving and coming back; plays the three tries of a fresh
// game one turn at a time, each steered toward an outcome; and once over
// shares at least once, then does a few extras (another stand-in, Share,
// Reload, leaving and coming back, a frozen click) before it sets the next
// day. The first Copied! and the first failure of a run are rested on
// (owesRest), and each way a Share can change the note comes first (owedMode).
// Leaving or reloading while over comes back to the same day with the extras
// still to do. Choices are made by weight (crumbsChoice.ts,
// pickWeighted) from the options given here. It registers no extractor.
import type { Tried } from './crumbScores.ts';
import { outcomeOf, outcomesOf, type Outcome } from './runPlan.ts';
import type { ClipboardMode, ShareWatch } from './shareWatch.ts';
import { arrayCrumbOf } from './swapWatch.ts';

/** Something to do once over, after the first Share. */
export type Extra = 'place' | 'share' | 'reload' | 'leave' | 'frozenSlot' | 'frozenRun';
export type Asking = 'reload' | 'leave';

export type Turn =
  /** Before Run: swaps still to make toward `want` (the partner of a picked slot once chosen); then Skip after `steps` captions (0: at once). */
  | { status: 'swapping'; swapsLeft: number; want: Outcome; partner: number | null; steps: number; last: boolean }
  /** After Run (at `ranAt`, ms) until the try ends. `progress` is the last progress seen once the run began. */
  | { status: 'running'; steps: number; last: boolean; ranAt: number; progress: string | null };

export type Plan =
  /** The day to ask for: set it (`set`: by forgetDays or chooseReply, or done), then ask by `how`; take the next crumb shown after `from`. `extras` are carried back to a game over. */
  | { status: 'asking'; reply: string; set: 'forget' | 'choose' | 'done'; how: Asking; from: string | null; extras: Extra[] | null }
  /** A fresh game of `arrival`: what each try still to plan should come to, and the turn under way. */
  | { status: 'playing'; arrival: string; wants: Outcome[]; turn: Turn | null }
  /** The game of `arrival` is over: share once, then the extras, in order. */
  | { status: 'over'; arrival: string; shared: boolean; extras: Extra[] }
  /** Shared, and left alone since `since` (ms): what the page shows must stay. Then the extras. */
  | { status: 'resting'; arrival: string; since: number; extras: Extra[] };

export type PlanEvent =
  | { type: 'chose'; reply: string; forget: boolean; how: Asking }
  /** The day was set (the custom action was taken) while `from` was shown: only a crumb shown after it counts. */
  | { type: 'set'; from: string | null }
  /** A crumb is shown: fresh (play `wants`) or over (do `extras`). */
  | { type: 'shown'; arrival: string; over: boolean; wants: Outcome[]; extras: Extra[] }
  | { type: 'planned'; turn: Extract<Turn, { status: 'swapping' }> }
  | { type: 'aimed'; partner: number }
  | { type: 'swapped' }
  | { type: 'ran'; at: number }
  | { type: 'moved'; progress: string }
  /** A try ended, and the game goes on. */
  | { type: 'ended' }
  | { type: 'over'; extras: Extra[] }
  | { type: 'shared' }
  /** The first extra was done: a stand-in placed, a Share made, a frozen click. */
  | { type: 'extraDone' }
  /** A stand-in was placed for a turn owed (owedMode): share with it before the extras. */
  | { type: 'owed' }
  | { type: 'rest'; at: number }
  | { type: 'rested' }
  /** The first extra, Reload or leaving, was taken: ask for the same day again. */
  | { type: 'leaving'; reply: string; how: Asking };

/** A running turn after a step caption: one waiting for steps counts this one, but for the first seen. */
function moved(turn: Extract<Turn, { status: 'running' }>, progress: string): Turn {
  if (turn.progress === progress) return turn;
  const steps = turn.progress !== null && turn.steps > 0 ? turn.steps - 1 : turn.steps;
  return { ...turn, progress, steps };
}

export function planTransition(plan: Plan, event: PlanEvent): Plan {
  const turn = plan.status === 'playing' ? plan.turn : null;
  switch (event.type) {
    case 'chose':
      return {
        status: 'asking', reply: event.reply, set: event.forget ? 'forget' : 'choose', how: event.how,
        from: plan.status === 'asking' ? plan.from : plan.arrival, extras: null,
      };
    case 'set':
      return plan.status === 'asking' && plan.set !== 'done' ? { ...plan, set: 'done', from: event.from ?? plan.from } : plan;
    case 'shown':
      if (plan.status !== 'asking' || plan.set !== 'done' || plan.from === event.arrival) return plan;
      return event.over
        ? { status: 'over', arrival: event.arrival, shared: false, extras: plan.extras ?? event.extras }
        : { status: 'playing', arrival: event.arrival, wants: event.wants, turn: null };
    case 'planned':
      return plan.status === 'playing' && turn === null ? { ...plan, wants: plan.wants.slice(1), turn: event.turn } : plan;
    case 'aimed':
      return plan.status === 'playing' && turn?.status === 'swapping' ? { ...plan, turn: { ...turn, partner: event.partner } } : plan;
    case 'swapped':
      return plan.status === 'playing' && turn?.status === 'swapping'
        ? { ...plan, turn: { ...turn, swapsLeft: Math.max(0, turn.swapsLeft - 1), partner: null } } : plan;
    case 'ran':
      return plan.status === 'playing' && turn?.status === 'swapping'
        ? { ...plan, turn: { status: 'running', steps: turn.steps, last: turn.last, ranAt: event.at, progress: null } } : plan;
    case 'moved':
      return plan.status === 'playing' && turn?.status === 'running' ? { ...plan, turn: moved(turn, event.progress) } : plan;
    case 'ended':
      return plan.status === 'playing' && turn?.status === 'running' ? { ...plan, turn: null } : plan;
    case 'over':
      return plan.status === 'playing' ? { status: 'over', arrival: plan.arrival, shared: false, extras: event.extras } : plan;
    case 'shared':
      return plan.status === 'over' && !plan.shared ? { ...plan, shared: true } : plan;
    case 'extraDone':
      return plan.status === 'over' && plan.shared && plan.extras.length > 0 ? { ...plan, extras: plan.extras.slice(1) } : plan;
    case 'owed':
      return plan.status === 'over' && plan.shared ? { ...plan, extras: ['share', ...plan.extras] } : plan;
    case 'rest':
      return plan.status === 'over' && plan.shared ? { status: 'resting', arrival: plan.arrival, since: event.at, extras: plan.extras } : plan;
    case 'rested':
      return plan.status === 'resting' ? { status: 'over', arrival: plan.arrival, shared: true, extras: plan.extras } : plan;
    case 'leaving':
      return plan.status === 'over'
        ? { status: 'asking', reply: event.reply, set: 'done', how: event.how, from: plan.arrival, extras: plan.extras.slice(1) }
        : plan;
    default:
      return event satisfies never;
  }
}

/** Weighted options, for pickWeighted. */
export type Options<T> = [number, T][];

/** The dated array replies, by date. */
export const DAYS: readonly string[] = ['quicksort', 'bubble', 'insertion', 'avl', 'forced-order', 'upset'];
export const UNDATED = 'undated';

/** The next day to ask for, or forgetting the days first (then the earliest day). */
export type DayChoice = { reply: string; forget: boolean };

/** Whether the days finished in a row up to `reply`'s end at a missing day with a finished one right before it: a streak must stop there. */
export function gapBefore(finished: readonly string[], reply: string): boolean {
  let day = DAYS.indexOf(reply);
  while (day >= 0 && finished.includes(DAYS[day])) day -= 1;
  return day > 0 && finished.includes(DAYS[day - 1]);
}

/**
 * The days to choose from, with the days finished, the replies shown so far
 * (`seen`) and whether a game ended after a gap (gapBefore) in this run:
 * mostly the first unfinished day after the earliest finished one (the
 * earliest day when none is), so streaks of 3 and more come up; but the one
 * after it until there was a gap, which is then filled. Now and then another
 * unfinished day, a finished one (it must come back over) or the undated
 * crumb; forgetting the days when all are finished, and now and then once
 * three are.
 * A template not shown yet weighs more, so all come up early in a run, and the
 * undated crumb nearly always comes third or fourth: it must show no streak,
 * however many days are finished.
 */
export function dayOptions(finished: readonly string[], seen: (reply: string) => number, hadGap: boolean): Options<DayChoice> {
  const done = DAYS.filter((day) => finished.includes(day));
  const open = DAYS.filter((day) => !finished.includes(day));
  const forget: DayChoice = { reply: DAYS[0], forget: true };
  if (open.length === 0) return [[1, forget]];
  const after = open.filter((day) => done.length === 0 || DAYS.indexOf(day) > DAYS.indexOf(done[0]));
  const skips = !hadGap && done.length > 0 && after.length > 1;
  const next = after.at(skips ? 1 : 0) ?? null;
  const fresh = (reply: string) => (seen(reply) === 0 ? 3 : 1);
  const options: Options<DayChoice> = [
    ...open.map((reply): [number, DayChoice] => [reply === next ? 12 * fresh(reply) : fresh(reply), { reply, forget: false }]),
    ...done.map((reply): [number, DayChoice] => [1, { reply, forget: false }]),
    [seen(UNDATED) > 0 ? 1 : done.length < 2 ? 1 : 300, { reply: UNDATED, forget: false }],
  ];
  return done.length > 2 ? [...options, [1, forget]] : options;
}

/**
 * What each of a game's three tries should come to: often the best is not
 * the last, a miss follows a solved try, or (where the crumb can miss) all
 * three miss. All missed, and the goal with the last try missed, weigh most
 * until a game went so (`had` its word, gameWords). Quicksort and AVL always solve.
 */
export function wantsOptions(reply: string, had: (word: 'allMissed' | 'goalThenMissed') => boolean): Options<Outcome[]> {
  if (!outcomesOf(reply).includes('missed')) return [[3, ['goal', 'below', 'below']], [2, ['below', 'goal', 'below']], [1, ['below', 'below', 'goal']]];
  // Insertion and upset reach the goal only 3 swaps from their start, so not in the first try.
  const goalFirst = arrayCrumbOf(reply).template !== 'insertion-beats-merge' && arrayCrumbOf(reply).template !== 'upset-bst-beats-avl';
  return [
    [had('goalThenMissed') ? 4 : 12, ['below', 'goal', 'missed']], [goalFirst ? 3 : 0, ['goal', 'missed', 'below']], [had('allMissed') ? 2 : 12, ['missed', 'missed', 'missed']],
    [1, ['below', 'goal', 'below']], [1, ['missed', 'below', 'goal']],
  ];
}

/**
 * The extras once over, each with its weight: another stand-in is shared with
 * at once, and Share twice in a row is two Shares. On a dated crumb Reload and
 * leaving weigh most until a finished game came back that way, so nearly every
 * run sees both; an undated one comes back afresh, a whole game more, so there
 * they weigh little.
 */
export function extraOptions(dated: boolean, cameBack: (way: 'reload' | 'leave') => boolean): Options<Extra[]> {
  const back = (way: 'reload' | 'leave') => (!dated ? 1 : cameBack(way) ? 3 : 20);
  return [
    [6, ['place', 'share']], [2, ['share']], [2, ['share', 'share']], [back('reload'), ['reload']], [back('leave'), ['leave']],
    [2, ['frozenSlot']], [2, ['frozenRun']],
  ];
}

/** Whether to leave the page alone for a while after a Share: once a run for each note, so a note or last word that goes away by itself is seen. */
export const owesRest = (note: ShareWatch['status'], rested: ReadonlySet<ShareWatch['status']>): boolean => note !== 'quiet' && !rested.has(note);

/** How many extras to do once over. */
export const EXTRA_COUNTS: Options<number> = [[3, 1], [3, 2], [2, 3], [1, 4]];

/** The modes whose Share changes each note. */
const TURNS: Readonly<Record<ShareWatch['status'], readonly ClipboardMode[]>> = { quiet: [], copied: ['refuses', 'missing'], failed: ['copies'] };

/**
 * The mode to share with next, before any extra, so the note changes in a way
 * this run has not seen (`turned`: a Share with this mode after this note);
 * null when there is none left.
 */
export const owedMode = (note: ShareWatch['status'], turned: (mode: ClipboardMode) => boolean): ClipboardMode | null =>
  TURNS[note].find((mode) => !turned(mode)) ?? null;

/**
 * The mode of the next stand-in, by the note now and how often each mode was
 * shared so far: away from the note, so Copied! turns to the failure and
 * back, and toward the mode shared least.
 */
export function modeOptions(note: ShareWatch['status'], shared: (mode: ClipboardMode) => number): Options<ClipboardMode> {
  const modes: ClipboardMode[] = ['copies', 'refuses', 'missing'];
  const least = Math.min(...modes.map(shared));
  return modes.map((mode): [number, ClipboardMode] => {
    const turns = (note === 'copied' && mode !== 'copies') || (note === 'failed' && mode === 'copies') ? 4 : 1;
    return [turns * (shared(mode) === least ? 2 : 1), mode];
  });
}

/** Words for the trace about a finished game: its best try is not the last, a miss follows a solved try, the goal is reached and the last try missed, all missed. */
export function gameWords(tries: readonly Tried[]): string[] {
  const scores = tries.map((tried) => (tried.kind === 'solved' ? tried.score : null));
  const best = Math.max(...scores.map((score) => score ?? -Infinity));
  const last = scores.at(-1);
  const words = [`outcomes:${tries.map(outcomeOf).join(',')}`];
  if (best !== -Infinity && last !== best) words.push('bestNotLast');
  if (tries.some((tried, i) => tried.kind === 'missed' && tries[i - 1]?.kind === 'solved')) words.push('missAfterSolved');
  if (tries.some((tried, i) => tried.kind === 'missed' && i > 0 && outcomeOf(tries[i - 1]) === 'goal')) words.push('missAfterGoal');
  if (last === null && tries.some((tried) => outcomeOf(tried) === 'goal')) words.push('goalThenMissed');
  if (scores.every((score) => score === null)) words.push('allMissed');
  return words;
}

/** Whether a reply's crumb has a date, so it is kept and comes back over. */
export const isDated = (reply: string): boolean => arrayCrumbOf(reply).date !== undefined;
