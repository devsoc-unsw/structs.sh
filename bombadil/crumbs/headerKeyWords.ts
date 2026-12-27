// The trace's words of the header keys spec (3a.7d), pure, for the
// generator's plan (headerKeyPlan.ts), which owes them by these exact names.
// headerKeys.ts writes those of a key on the header or Share
// (`key:<stop>:<key>`, `dead:<stop>:<key>`, `about:<what>`),
// headerKeyReader.ts `themeMoved:<time>`, `left:...`, `leaveAt:<way>:<moment>` and
// `came:<how>`, shareReader.ts `share:<mode>`, `turn:<note>><mode>` and
// `note:<from>><to>`, and headerReader.ts `theme:<moment>:<stages>`. ALL_WORDS
// are those a 90s run is meant to bring. It registers no extractor.
import { TIMES, type Time } from './cameraWords.ts';
import { themeWord, type Moment } from './headerPlan.ts';
import type { Way } from './leaveWatch.ts';
import type { Stages } from './playbackWatch.ts';
import { CLIPBOARD_MODES, type ShareWatch } from './shareWatch.ts';

/** The moments a theme key is owed in, as headerPlan.ts names them. */
export const THEME_MOMENTS: readonly Moment[] = ['before', 'playing', 'complete', 'over'];
export const STAGES: readonly Stages[] = ['one', 'two'];
/** The moments of a way out, by the game's status then. */
export const LEAVE_MOMENTS = ['ready', 'run', 'over'] as const;
export type LeaveMoment = (typeof LEAVE_MOMENTS)[number];
export const WAYS: readonly Way[] = ['goBack', 'home'];
const NOTES: readonly ShareWatch['status'][] = ['quiet', 'copied', 'failed'];

/** A key that does nothing on a stop of the header or Share, by the name of its word. */
export type DeadKey = 'escape' | 'arrow' | 'space';
export const deadWord = (stop: string, key: DeadKey): string => `dead:${stop}:${key}`;
/** The moment of a way out, by the run watch's status; null while no game is shown. */
export const leaveMomentOf = (status: string): LeaveMoment | null => (status === 'running' ? 'run' : status === 'ready' || status === 'over' ? status : null);
/** A way out pressed at a moment: each is owed at each, as one may be dead only then. */
export const leaveAtWord = (way: Way, moment: LeaveMoment): string => `leaveAt:${way}:${moment}`;
export const themeMovedWord = (time: Time): string => `themeMoved:${time}`;
export const turnWord = (note: ShareWatch['status'], mode: string): string => `turn:${note}>${mode}`;

/** The words of About by keys. */
export const ABOUT_WORDS: readonly string[] = [
  'about:tabOn', 'about:tabOff', 'key:about:enter', 'key:about:space', 'about:opens', 'about:closes', 'about:escape',
  deadWord('about', 'escape'), deadWord('about', 'arrow'),
];
/** The words of the keys on the ways out, and where they led. */
export const WAY_WORDS: readonly string[] = ['key:goBack:enter', 'key:goBack:space', 'key:home:enter', 'left:goBack:back', 'left:goBack:push', 'left:home'];
/** The words of the ways out by key. */
export const LEAVE_WORDS: readonly string[] = [...WAY_WORDS, ...WAYS.flatMap((way) => LEAVE_MOMENTS.map((moment) => leaveAtWord(way, moment))), 'came:fresh', 'came:over'];
/** The words of Share by keys. */
export const SHARE_WORDS: readonly string[] = [
  'key:share:enter', 'key:share:space', deadWord('share', 'escape'), deadWord('share', 'arrow'),
  ...CLIPBOARD_MODES.map((mode) => `share:${mode}`),
  ...NOTES.flatMap((note) => CLIPBOARD_MODES.map((mode) => turnWord(note, mode))),
  'note:copied>failed', 'note:failed>copied',
];

/** Every word a 90s run is meant to bring, by its exact name. */
export const ALL_WORDS: readonly string[] = [
  ...ABOUT_WORDS,
  ...LEAVE_WORDS,
  ...SHARE_WORDS,
  'key:theme:enter', 'key:theme:space', deadWord('theme', 'escape'), deadWord('theme', 'arrow'),
  deadWord('goBack', 'escape'), deadWord('goBack', 'arrow'), deadWord('home', 'space'), deadWord('home', 'escape'), deadWord('home', 'arrow'),
  ...TIMES.map(themeMovedWord),
  ...THEME_MOMENTS.flatMap((moment) => STAGES.map((stages) => themeWord(moment, stages))),
];
