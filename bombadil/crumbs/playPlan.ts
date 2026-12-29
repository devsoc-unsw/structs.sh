// What the playback spec's generator (playActions.ts) is doing, as a pure
// reducer, and the pure policies it chooses by. The plan asks for a crumb
// (started over), then plays its game one segment at a time: before a try
// (0 or 1 swap, Run), the try (moves on the toolbar while it runs, then an
// ending), and the replay after it (moves, then a swap, Run at once, Run
// while it plays, or the next crumb once over). Each segment is a list of
// acts done one after the other; a segment the page has moved past is
// dropped for the one it shows. The moves are chosen in playMoves.ts; the
// endings and what follows a replay here, those seen least (the words of the
// trace, `seen`) first, so rare moments are aimed for until they happened. It
// registers no extractor.
import type { ButtonName } from './playbackWatch.ts';
import type { Move, Options } from './playMoves.ts';

/** How a try is ended: the game's Skip, Skip to the end, a drag past the slider's end, or the slider near the end then Next or Play until the end. */
export type Ending = 'gameSkip' | 'toolbarEnd' | 'dragEnd' | 'nearNext' | 'nearPlay';
/** What follows a replay: a swap, Run at once (paused or while it plays), or the next crumb once over. */
export type Then = 'swap' | 'run' | 'runPlaying' | 'nextCrumb';

export type Act =
  | { type: 'button'; name: ButtonName }
  /** A click on the slider's rail: anywhere away from the thumb, at a place kept earlier, or at 97%. */
  | { type: 'rail'; at: 'any' | 'earlier' | 'nearEnd' }
  /** A drag by the thumb, released on the rail or past its right end. */
  | { type: 'drag'; to: 'any' | 'pastEnd' }
  | { type: 'menu' }
  | { type: 'choose'; speed: string }
  /** Leave the page alone for `ms`, playing (Play first when it is not) or as it is. */
  | { type: 'hold'; ms: number; playing: boolean }
  /** Next until the end, or Play and wait for it. */
  | { type: 'untilEnd'; by: 'next' | 'play' }
  | { type: 'gameSkip' }
  | { type: 'run' }
  | { type: 'swap' }
  /** On a phone: scroll to the top of the page, where two drawings push the toolbar below the window. */
  | { type: 'away' }
  | { type: 'nextCrumb' }
  /** Chosen when it comes up, by what the page shows then: a move, the try's ending, or what follows a replay. */
  | { type: 'move' }
  | { type: 'end' }
  | { type: 'then' };

/** A part of a game: before try `k`, try `k`, or the replay after it. */
export type Segment = { kind: 'before' | 'try' | 'replay'; k: number };

/** A plan of acts `A` (3a.5's by default; the toolbar keys spec, 3a.7b, plans its own). */
export type Plan<A = Act> =
  /** The next crumb: start over, then ask; play the next crumb shown after `from`. */
  | { status: 'asking'; reply: string; from: string | null; startedOver: boolean }
  /** The game of `arrival`: the acts still to do in `segment`, the first held since `since` (ms) when it is a hold. */
  | { status: 'game'; arrival: string; segment: Segment | null; acts: A[]; since: number | null };

export type PlanEvent<A = Act> =
  | { type: 'chose'; reply: string }
  /** Started over while `from` was shown: only a crumb shown after it counts. */
  | { type: 'startedOver'; from: string | null }
  | { type: 'shown'; arrival: string }
  | { type: 'planned'; segment: Segment; acts: A[] }
  /** The first act was done. */
  | { type: 'done' }
  /** The first act, a hold or a wait for the end, began at `at`. */
  | { type: 'began'; at: number }
  /** The first act is done by these acts instead. */
  | { type: 'replaced'; acts: A[] };

export function planTransition<A = Act>(plan: Plan<A>, event: PlanEvent<A>): Plan<A> {
  switch (event.type) {
    case 'chose':
      return { status: 'asking', reply: event.reply, from: plan.status === 'asking' ? plan.from : plan.arrival, startedOver: false };
    case 'startedOver':
      return plan.status === 'asking' && !plan.startedOver ? { ...plan, startedOver: true, from: event.from ?? plan.from } : plan;
    case 'shown':
      return plan.status === 'asking' && plan.startedOver && plan.from !== event.arrival
        ? { status: 'game', arrival: event.arrival, segment: null, acts: [], since: null } : plan;
    case 'planned':
      return plan.status === 'game' ? { ...plan, segment: event.segment, acts: event.acts, since: null } : plan;
    case 'done':
      return plan.status === 'game' && plan.acts.length > 0 ? { ...plan, acts: plan.acts.slice(1), since: null } : plan;
    case 'began':
      return plan.status === 'game' && plan.acts.length > 0 && plan.since === null ? { ...plan, since: event.at } : plan;
    case 'replaced':
      return plan.status === 'game' && plan.acts.length > 0 ? { ...plan, acts: [...event.acts, ...plan.acts.slice(1)], since: null } : plan;
    default:
      return event satisfies never;
  }
}

/** The segment a game shows: before a try (ready, the stages as arranged), the try under way, or the replay after the last one. */
export function segmentOf(status: 'ready' | 'running' | 'over', stages: 'before' | 'after' | null, tries: number): Segment {
  if (status === 'running') return { kind: 'try', k: tries };
  if (status === 'ready' && stages === 'before') return { kind: 'before', k: tries };
  return { kind: 'replay', k: tries - 1 };
}
export const sameSegment = (a: Segment | null, b: Segment): boolean => a !== null && a.kind === b.kind && a.k === b.k;

export const ENDINGS: readonly Ending[] = ['gameSkip', 'toolbarEnd', 'dragEnd', 'nearNext', 'nearPlay'];
/** The trace's word for a try ended each way (playExtractor.ts, endBy). */
export const ENDING_WORDS: Readonly<Record<Ending, string>> = {
  gameSkip: 'endBy:gameSkip', toolbarEnd: 'endBy:toolbarEnd', dragEnd: 'endBy:slider', nearNext: 'endBy:next', nearPlay: 'endBy:play',
};
/** The way to end a try: one seen least. */
export function endingOf(seen: (word: string) => number, pick: <T>(list: readonly T[]) => T | null): Ending {
  const least = Math.min(...ENDINGS.map((way) => seen(ENDING_WORDS[way])));
  return pick(ENDINGS.filter((way) => seen(ENDING_WORDS[way]) === least)) ?? 'gameSkip';
}

/** What follows a replay: once over, the next crumb; else a swap, Run at once or Run while it plays, those seen least weighing most. */
export function thenOptions(over: boolean, seen: (word: string) => number): Options<Then> {
  if (over) return [[1, 'nextCrumb']];
  const words: [Then, string][] = [['swap', 'swapAfterReplay'], ['run', 'runSame'], ['runPlaying', 'runWhilePlaying']];
  const least = Math.min(...words.map(([, word]) => seen(word)));
  return words.map(([then, word]): [number, Then] => [seen(word) === least ? 6 : 1, then]);
}

/** How long a new speed is played, so its pace can be told from the others' (speedRates.ts). */
const SPEED_MS = 1500;

/** The acts of a move. `firstPause`: the run's first pause is held 1.2s, so a toolbar that moves by itself is seen. */
export function actsOf(move: Move, at: { speed: string; firstPause: boolean; holdMs: number }): Act[] {
  switch (move) {
    case 'pause':
      return [{ type: 'button', name: 'play' }, ...(at.firstPause ? [{ type: 'hold', ms: 1200, playing: false } as const] : [])];
    case 'next':
      return [{ type: 'button', name: 'next' }];
    case 'nextTwice':
      return [{ type: 'button', name: 'next' }, { type: 'button', name: 'next' }];
    case 'back':
      return [{ type: 'button', name: 'back' }];
    case 'backAfterNext':
      return [{ type: 'button', name: 'next' }, { type: 'button', name: 'back' }];
    case 'start':
      return [{ type: 'button', name: 'start' }];
    case 'click':
      return [{ type: 'rail', at: 'any' }];
    case 'drag':
      return [{ type: 'drag', to: 'any' }];
    case 'earlier':
      return [{ type: 'rail', at: 'earlier' }];
    case 'play':
      return [{ type: 'hold', ms: at.holdMs, playing: true }];
    case 'speed':
      return [{ type: 'menu' }, { type: 'choose', speed: at.speed }, { type: 'hold', ms: SPEED_MS, playing: true }];
    case 'toEnd':
      return [{ type: 'button', name: 'end' }];
    default:
      return move satisfies never;
  }
}

/** Whether the act due is Next step: while a Next step with one stage is under way, that is Next twice's second, which does not wait for it. */
export const nextDue = (acts: readonly Act[]): boolean => acts.slice(0, 1).some((act) => act.type === 'button' && act.name === 'next');

/** The acts that end a try; near the end it first goes to at least 1× (`speedUp`), so the last steps take little time. */
export function endingActs(ending: Ending, speedUp: string | null): Act[] {
  const faster: Act[] = speedUp === null ? [] : [{ type: 'menu' }, { type: 'choose', speed: speedUp }];
  switch (ending) {
    case 'gameSkip':
      return [{ type: 'gameSkip' }];
    case 'toolbarEnd':
      return [{ type: 'button', name: 'end' }];
    case 'dragEnd':
      return [{ type: 'drag', to: 'pastEnd' }];
    case 'nearNext':
      return [...faster, { type: 'rail', at: 'nearEnd' }, { type: 'untilEnd', by: 'next' }];
    case 'nearPlay':
      return [...faster, { type: 'rail', at: 'nearEnd' }, { type: 'untilEnd', by: 'play' }];
    default:
      return ending satisfies never;
  }
}

/**
 * The acts of a segment, each move and ending chosen when it comes up: before
 * a try 0 or 1 swap and Run; a try first plays a while (a stretch at its
 * speed), then makes its moves and ends; a replay first rests (`rest`, once a
 * run: what changes by itself shows) and makes its moves, then what follows.
 */
export function segmentActs(segment: Segment, at: { swap: boolean; moves: number; rest: boolean }): Act[] {
  const moves = Array.from({ length: at.moves }, (): Act => ({ type: 'move' }));
  switch (segment.kind) {
    case 'before':
      return [...(at.swap ? [{ type: 'swap' } as const] : []), { type: 'run' }];
    case 'try':
      return [{ type: 'hold', ms: 900, playing: true }, ...moves, { type: 'end' }];
    case 'replay':
      return [...(at.rest ? [{ type: 'hold', ms: 2000, playing: false } as const] : []), ...moves, { type: 'then' }];
    default:
      return segment.kind satisfies never;
  }
}

/** The speed still to be chosen from an open list, which the next segment does first; none when the list is closed. */
export function pendingChoice(acts: readonly Act[], listOpen: boolean): Act[] {
  const next = acts.at(0);
  return listOpen && next?.type === 'choose' ? [next] : [];
}

/** The acts after a replay. Run while it plays first makes sure it plays. */
export function thenActs(then: Then): Act[] {
  switch (then) {
    case 'swap':
      return [{ type: 'swap' }];
    case 'run':
      return [{ type: 'run' }];
    case 'runPlaying':
      return [{ type: 'hold', ms: 300, playing: true }, { type: 'run' }];
    case 'nextCrumb':
      return [{ type: 'nextCrumb' }];
    default:
      return then satisfies never;
  }
}
