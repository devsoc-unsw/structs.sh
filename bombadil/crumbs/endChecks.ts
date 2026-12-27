// What /crumbs must show at the end of today's crumb (3a.4), as pure checks
// of a run watch (runWatch.ts) against the page: endDifference the score
// card's last words once over (the best score with its label, the Goal
// reached badge, the reason the last try missed, the last word),
// streakDifference the streak badge in a game, and shareDifference the share
// note and the texts the clipboard's stand-in was given (shareWatch.ts).
// Each is null when the page is right, else the first difference in words.
// Texts are written out here by hand (the template names in loadWatch.ts),
// never imported from client/, so a change there is caught. Unit tested in Node.
import type { Tried } from './crumbScores.ts';
import { streakOf, type Days } from './endDays.ts';
import { templateNameOf } from './loadWatch.ts';
import { chipOf } from './runChecks.ts';
import type { RunWatch } from './runWatch.ts';
import type { ClipboardMode, ShareWatch } from './shareWatch.ts';
import { firstDifference, show } from './swapChecks.ts';
import { arrayCrumbOf } from './swapWatch.ts';

export type SeenClipboard = { mode: ClipboardMode; texts: string[] };

export type SeenEnd = {
  /** The Score output with its label (`Highest 11`), null when not shown. */
  score: string | null;
  badge: string | null;
  miss: string | null;
  messages: string[];
  /** The streak badge, null when not shown. */
  streak: string | null;
  /** The clipboard's stand-in, null when none was placed since the page loaded. */
  clipboard: SeenClipboard | null;
};

const BADGE = 'Goal reached ⭐';
const NOTES: Readonly<Record<ShareWatch['status'], string>> = { quiet: '', copied: 'Copied!', failed: 'Couldn’t copy — try again.' };
const SITE = 'structs.sh/crumbs';

const daysText = (count: number): string => `${count} ${count === 1 ? 'day' : 'days'} 🔥`;

/** What Share must copy. `streak` as streakOf gives it. */
export function shareTextOf(reply: string, tries: readonly Tried[], streak: number | null): string {
  const crumb = arrayCrumbOf(reply);
  return [
    `Structs CRUMBS #${crumb.number} · ${templateNameOf(crumb)} · Goal ${crumb.goal}`,
    ...tries.map(chipOf),
    ...(streak !== null && streak > 0 ? [`Streak: ${daysText(streak)}`] : []),
    SITE,
  ].join('\n');
}

/** The best solved try (every array template scores higher as better), or null when none solved. */
function bestOf(tries: readonly Tried[]): Extract<Tried, { kind: 'solved' }> | null {
  let best: Extract<Tried, { kind: 'solved' }> | null = null;
  for (const tried of tries) if (tried.kind === 'solved' && (best === null || tried.score > best.score)) best = tried;
  return best;
}

/** The last word under the actions once over. */
function lastWordOf(tries: readonly Tried[]): string {
  const best = bestOf(tries);
  if (best === null) return 'Out of tries.';
  return `${best.goal ? 'You reached the goal!' : 'Out of tries.'} Your highest score was ${best.score}.`;
}

type Over = Extract<RunWatch, { status: 'over' }>;

/** The watch once over with the page seen; null while not over; else the difference. */
function overWith(watch: RunWatch, seen: SeenEnd | null): [Over, SeenEnd] | string | null {
  if (watch.status !== 'over') return null;
  return seen === null ? `${watch.board.reply}'s game is over, yet the page shows no game` : [watch, seen];
}

/** Score, badge, reason and last word once over; null while not over. */
export function endDifference(watch: RunWatch, seen: SeenEnd | null): string | null {
  const both = overWith(watch, seen);
  if (both === null || typeof both === 'string') return both;
  const [game, page] = both;
  const best = bestOf(game.tries);
  const last = game.tries.at(-1);
  const parts = firstDifference([
    ['the score', page.score, best === null ? null : `Highest ${best.score}`],
    ['the badge', page.badge, best?.goal ? BADGE : null],
    ['the reason', page.miss, last?.kind === 'missed' ? last.reason : null],
    ['the number of messages', page.messages.length, 2],
  ]);
  return parts ?? firstDifference([['the last word', page.messages[1], lastWordOf(game.tries)]]);
}

/** The streak badge while ready, running or over. */
export function streakDifference(watch: RunWatch, days: Days, seen: SeenEnd | null): string | null {
  switch (watch.status) {
    case 'away':
    case 'loading':
      return null;
    case 'ready':
    case 'running':
    case 'over': {
      const { reply } = watch.board;
      if (seen === null) return `${reply}'s crumb is being played, yet the page shows no game`;
      const streak = streakOf(days, reply);
      return firstDifference([['the streak badge', seen.streak, streak === null || streak === 0 ? null : daysText(streak)]]);
    }
    default:
      return watch satisfies never;
  }
}

/** The share note, and the texts the stand-in holds; null while not over. */
export function shareDifference(watch: RunWatch, share: ShareWatch, days: Days, seen: SeenEnd | null): string | null {
  const both = overWith(watch, seen);
  if (both === null || typeof both === 'string') return both;
  const [game, page] = both;
  const note = firstDifference([['the share note', page.messages.at(0) ?? '(no message)', NOTES[share.status]]]);
  if (note !== null) return note;
  const { clipboard } = page;
  if (clipboard === null) return share.asked === 0 ? null : `Share was asked to copy ${share.asked} times, yet no stand-in was placed`;
  const text = shareTextOf(game.board.reply, game.tries, streakOf(days, game.board.reply));
  if (clipboard.texts.length !== share.asked) return `the stand-in was given ${clipboard.texts.length} texts, not ${share.asked}`;
  const wrong = clipboard.texts.find((given) => given !== text);
  return wrong === undefined ? null : `Share copied ${show(wrong)}, not ${show(text)}`;
}
