// Reads the end of the game on /crumbs for the ending spec (3a.4): the Score
// with its label, the streak badge, the clipboard's stand-in (endCustom.ts)
// and where Share is. The badge, the reason and the messages are read with
// the rest of the game (runPage.ts). A part must really be seen (swapPage.ts,
// seenText): when it is not, its text says so, so it differs. It registers no extractor.
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { textOf } from './crumbsPage.ts';
import type { SeenClipboard, SeenEnd } from './endChecks.ts';
import { STAND_IN_KEY, type StandIn } from './endCustom.ts';
import { reachTarget } from './reachPage.ts';
import type { SeenRun } from './runChecks.ts';
import { CLIPBOARD_MODES } from './shareWatch.ts';
import type { Box } from './swapChecks.ts';
import { boxOf, gameButton, scoreOutput, seenText } from './swapPage.ts';

/** Share: its box, where to click it, and whether it is enabled and can be clicked; off screen, once scrolled to (reachPage.ts). */
export type ShareSpot = { box: Box; target: ClickTarget | null; enabled: boolean; clickable: boolean };

export function shareSpot(doc: Document, win: Window): ShareSpot | null {
  const button = gameButton(doc, 'Share');
  if (button === undefined) return null;
  return { box: boxOf(button), target: reachTarget(doc, win, button, true), enabled: !button.disabled, clickable: reachTarget(doc, win, button) !== null };
}

/** The stand-in placed last on this window, or null. */
function standInOf(win: Window): StandIn | null {
  const found: unknown = Reflect.get(win, STAND_IN_KEY);
  if (found === null || typeof found !== 'object') return null;
  const { mode, texts, placedAt } = found as Partial<StandIn>;
  if (!CLIPBOARD_MODES.some((known) => known === mode) || !Array.isArray(texts) || typeof placedAt !== 'number') return null;
  return found as StandIn;
}

/**
 * The stand-in, when one was placed since `since` (Date.now() of this
 * arrival) and is still what navigator.clipboard is, so Share would reach
 * it and not the real clipboard; else null.
 */
export function seenClipboard(win: Window, since: number): SeenClipboard | null {
  const standIn = standInOf(win);
  if (standIn === null || standIn.placedAt < since || win.navigator.clipboard !== standIn.clipboard) return null;
  return { mode: standIn.mode, texts: [...standIn.texts] };
}

/** The Score with the label before it (`Highest 11`); each must really be seen. */
function labelledScore(doc: Document, win: Window, score: Element): string {
  const value = seenText(doc, win, score);
  const line = score.parentElement;
  if (line === null || value !== textOf(score)) return value;
  return seenText(doc, win, line);
}

/** The end as the page shows it, null when it shows no game (`seen`). */
export function readEnd(doc: Document, win: Window, seen: SeenRun | null, clipboard: SeenClipboard | null): SeenEnd | null {
  if (seen === null) return null;
  const score = scoreOutput(doc);
  const streak = doc.querySelector('main output[aria-label="Streak"]');
  return {
    score: score === null ? null : labelledScore(doc, win, score),
    badge: seen.badge,
    miss: seen.miss,
    messages: seen.messages,
    streak: streak === null ? null : seenText(doc, win, streak),
    clipboard,
  };
}
