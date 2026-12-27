// When the header spec's generator (headerActions.ts) turns aside from the
// game to the header (3a.6), as pure policies. What a theme switch or About
// does may depend on when it is used, so the run owes each in every moment
// of the game it can come in: before a run, with a slot picked, playing,
// during a Next step with one stage, paused, at the end, replaying and once
// over; theme switches with one stage and with two, and, where the stages
// rest, one switch that is compared. The trace's words
// (headerExtractor.ts, did) tell what was done; what is still owed weighs
// most. The words are made here, one function per word, for the generator
// and the extractor alike. Unit tested in Node; it registers no extractor.
import type { Options, Seen } from './playMoves.ts';
import type { PlaybackWatch, Stages } from './playbackWatch.ts';
import { recolourWord } from './recolour.ts';

/** Where the game is when an aside comes; null when none may come. */
export type Moment = 'before' | 'picked' | 'playing' | 'next' | 'paused' | 'complete' | 'replaying' | 'over';
export const MOMENTS: readonly Moment[] = ['before', 'picked', 'playing', 'next', 'paused', 'complete', 'replaying', 'over'];
/** A turn aside in one state: one theme click, two at once, a click on About, or the pointer brought to rest on it. */
export type Aside = 'theme' | 'themeTwice' | 'about' | 'hover';

/** The trace's word for a theme switch in a moment, with the crumb's stages. */
export const themeWord = (moment: Moment, stages: Stages): string => `theme:${moment}:${stages}`;
/** The trace's word for one theme switch at rest in a moment, with the crumb's stages, compared with the other theme's look (two clicks at once end in the same theme and tell less). */
export const comparedWord = (moment: Moment, stages: Stages): string => `compared:${moment}:${stages}`;
export const aboutWord = (moment: Moment): string => `about:${moment}`;
export const hoverWord = (moment: Moment): string => `hover:${moment}`;
/** Two theme clicks in consecutive states. */
export const THEME_TWICE = 'themeTwice';
/** A theme click back after a switch was compared. */
export const THEME_BACK = 'themeBack';
/** A theme switch on / between two crumbs. */
export const THEME_HOME = 'themeHome';
/** Leaving /crumbs by Go back while asking for the next crumb, and coming back. */
export const LEFT_AND_BACK = 'leftAndBack';
/** The trace's words that tell a switch was compared (recolour.ts). */
const COMPARED = [recolourWord('light', 'dark'), recolourWord('dark', 'light')];

/** The plain facts a moment is told by. */
export type MomentFacts = {
  /** The run watch's status (runWatch.ts): ready, running, over, or away or loading. */
  watch: string;
  /** Whether a slot of the board is picked. */
  picked: boolean;
  playback: PlaybackWatch['status'];
  /** The action the toolbar is landing, when landing. */
  landing: string | null;
  stages: Stages | null;
};

/** The moment of the game, or null when no aside may come (away, loading, landing anything but Next step with one stage, a replay over). */
export function momentOf(facts: MomentFacts): Moment | null {
  const { watch, playback, stages } = facts;
  if (stages === null || (watch !== 'ready' && watch !== 'running' && watch !== 'over')) return null;
  // A slot picked comes first: in a replay too, where the run stays on the stages until the swap.
  if (watch === 'ready' && facts.picked && playback !== 'landing') return 'picked';
  switch (playback) {
    case 'idle':
      return watch === 'ready' ? 'before' : null;
    case 'playing':
      return watch === 'ready' ? 'replaying' : watch === 'over' ? null : 'playing';
    case 'landing':
      return facts.landing === 'Next step' && stages === 'one' ? 'next' : null;
    case 'paused':
      return watch === 'over' ? 'over' : 'paused';
    case 'complete':
      return watch === 'over' ? 'over' : 'complete';
    default:
      return playback satisfies never;
  }
}

/** Whether a moment is one where a run rests on the stages. */
const atRest = (moment: Moment): boolean => moment === 'paused' || moment === 'complete' || moment === 'over';
/** Whether a theme click in this moment is held until the stages rest: they may rest there, so the switch can be compared. */
export const holdsForRest = (moment: Moment): boolean => atRest(moment) || moment === 'before' || moment === 'picked';
/** What each thing still owed adds to an aside's weight of 1. */
const OWED = 8;
/** The weight of nothing, per aside that can come: with nothing owed about one chance in four turns aside. */
const NOTHING_PER_ASIDE = 3;

/** The asides that can come in a moment: in a Next step with one stage only the theme. */
const asidesIn = (moment: Moment): Aside[] => (moment === 'next' ? ['theme', 'themeTwice'] : ['theme', 'themeTwice', 'about', 'hover']);

/** The words an aside would bring in this moment; a switch compares something only where the stages draw something. */
function wordsOf(aside: Aside, moment: Moment, stages: Stages, seen: Seen, drawn: boolean): string[] {
  switch (aside) {
    case 'theme':
      return [themeWord(moment, stages), ...(holdsForRest(moment) && drawn ? [comparedWord(moment, stages)] : []), ...(atRest(moment) && COMPARED.some((word) => seen(word) > 0) ? [THEME_BACK] : [])];
    case 'themeTwice':
      return [themeWord(moment, stages), THEME_TWICE];
    case 'about':
      return [aboutWord(moment)];
    case 'hover':
      return [hoverWord(moment)];
    default:
      return aside satisfies never;
  }
}

/** The asides to choose from in this moment, and nothing, those still owed weighing most (see the top). `drawn`: the stages draw something (a tree crumb's are empty before a run). */
export function asideOptions(seen: Seen, moment: Moment, stages: Stages, drawn = true): Options<Aside | null> {
  const asides = asidesIn(moment);
  const options = asides.map((aside): [number, Aside | null] => [1 + OWED * wordsOf(aside, moment, stages, seen, drawn).filter((word) => seen(word) === 0).length, aside]);
  return [...options, [NOTHING_PER_ASIDE * asides.length, null]];
}

/**
 * The generator's asides over time: idle until `notBefore` (asides are at
 * least ASIDE_GAP_MS apart); holding a theme click chosen in a moment at rest
 * until the stages have rested, so the switch is compared, or until `until`;
 * or owing the second click of two at once in the very next state.
 */
export type AsideState =
  | { status: 'idle'; notBefore: number }
  | { status: 'holding'; aside: 'theme' | 'themeTwice'; until: number }
  | { status: 'second' };
export type AsideEvent =
  /** An aside was taken now: one click, the first of two, About or the pointer brought to About. */
  | { type: 'took'; aside: Aside; now: number }
  /** A theme click was chosen at rest, to be taken once the stages rest. */
  | { type: 'held'; aside: 'theme' | 'themeTwice'; now: number }
  /** The second theme click was taken now. */
  | { type: 'tookSecond'; now: number }
  /** What was held or owed cannot be done any more (the page moved on, or the toggle is gone). */
  | { type: 'broke'; now: number };

/** How long after an aside the next may come, and how long a theme click is held for the stages to rest, in ms. */
export const ASIDE_GAP_MS = 500;
export const HOLD_MS = 1500;
export const NO_ASIDE: AsideState = { status: 'idle', notBefore: 0 };
const idleFrom = (now: number): AsideState => ({ status: 'idle', notBefore: now + ASIDE_GAP_MS });

export function asideTransition(state: AsideState, event: AsideEvent): AsideState {
  switch (event.type) {
    case 'took':
      return event.aside === 'themeTwice' ? { status: 'second' } : idleFrom(event.now);
    case 'held':
      return state.status === 'idle' ? { status: 'holding', aside: event.aside, until: event.now + HOLD_MS } : state;
    case 'tookSecond':
      return state.status === 'second' ? idleFrom(event.now) : state;
    case 'broke':
      return state.status === 'idle' ? state : idleFrom(event.now);
    default:
      return event satisfies never;
  }
}

/** Whether a new aside may be chosen now. */
export const asideDue = (state: AsideState, now: number): boolean => state.status === 'idle' && now >= state.notBefore;
