// The custom actions of the ending spec (3a.4), beside chooseReply
// (crumbsCustom.ts), which changes the day and keeps the days finished.
// placeClipboard puts a stand-in at navigator.clipboard, so Share never
// reaches the real clipboard, which might be the developer's own; it is gone
// after a reload. forgetDays starts the days over: the reply cookie, and no
// days finished, neither the client's nor the spec's own.
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import { REPLY_COOKIE } from './crumbReplies.ts';
import { HISTORY_KEY } from './crumbsCustom.ts';
import type { ClipboardMode } from './shareWatch.ts';

export const PLACE_CLIPBOARD = 'placeClipboard';
export const FORGET_DAYS = 'forgetDays';
/** Where the spec keeps its own days (endDays.ts) in sessionStorage: an extractor's module state is lost on a reload. */
export const DAYS_KEY = 'bombadil-crumbs-days';
/** Where the stand-in placed last is kept on window, for the extractor to read. */
export const STAND_IN_KEY = 'bombadilClipboard';

/** The stand-in: its mode, the texts it was given, when it was placed (Date.now()), and what it put at navigator.clipboard. */
export type StandIn = { mode: ClipboardMode; texts: string[]; placedAt: number; clipboard: { writeText: (text: string) => Promise<void> } | undefined };

/**
 * Puts a new stand-in at navigator.clipboard: `copies` records the text and
 * fulfils, `refuses` records it and rejects, `missing` leaves
 * navigator.clipboard undefined. It starts with no texts.
 */
export const placeClipboard = registerCustomAction(PLACE_CLIPBOARD, async (_doc: Document, win: Window, mode: ClipboardMode) => {
  const texts: string[] = [];
  const writeText = (text: string): Promise<void> => {
    texts.push(String(text));
    return mode === 'copies' ? Promise.resolve() : Promise.reject(new DOMException('The stand-in refuses to copy', 'NotAllowedError'));
  };
  const clipboard = mode === 'missing' ? undefined : { writeText };
  Object.defineProperty(win.navigator, 'clipboard', { value: clipboard, configurable: true });
  const standIn: StandIn = { mode, texts, placedAt: Date.now(), clipboard };
  Object.defineProperty(win, STAND_IN_KEY, { value: standIn, configurable: true });
});

/** Sets the reply cookie to `name`, and forgets every day finished: the client's saved tries and the spec's own days. */
export const forgetDays = registerCustomAction(FORGET_DAYS, async (doc: Document, win: Window, name: string) => {
  doc.cookie = `${REPLY_COOKIE}=${name}; path=/; SameSite=Lax`;
  win.localStorage.removeItem(HISTORY_KEY);
  win.sessionStorage.removeItem(DAYS_KEY);
});
