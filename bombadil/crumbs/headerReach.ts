// Pure phone-scrolling helpers for the header and loading specs (3a.8d):
// keeping a pending header aside while scrolling the header back onto screen
// on a phone, choosing a safe hover origin off every drawing, and deciding
// when to scroll down before leaving /crumbs so Go back and the home link are
// exercised from a scrolled-down page too. Registers no extractor; unit tested
// in headerReach.test.mjs.
import type { HeaderSpot } from './headerPage.ts';
import { onScreen, type PageScroll } from './reach.ts';

/** A header action waiting for the header to scroll onto screen on a phone. */
export type HeaderWant = 'theme' | 'themeTwice' | 'about' | 'hover' | 'goBack' | 'homeTheme';

export type HeaderReach =
  | { status: 'free' }
  | { status: 'want'; what: HeaderWant; where: string };

export type HeaderReachEvent =
  | { type: 'wanted'; what: HeaderWant; where: string }
  | { type: 'at'; where: string }
  | { type: 'dropped' };

export const FREE_HEADER: HeaderReach = { status: 'free' };

/** Desktop empty margin to start a drag onto About; off every control at 1280x800. */
const DESKTOP_HOVER_ORIGIN = { x: 20, y: 500 };
/** Minimum overflow (px) before scrolling down on a phone to push the header off screen. */
const MIN_SCROLL_ROOM_PX = 100;
/** Chance to scroll down before leaving once both scrolled ways out have been seen. */
const SCROLL_LEAVE_CHANCE = 0.35;

export function headerReachTransition(state: HeaderReach, event: HeaderReachEvent): HeaderReach {
  switch (event.type) {
    case 'wanted':
      return { status: 'want', what: event.what, where: event.where };
    case 'at':
      return state.status === 'free' || state.where === event.where ? state : FREE_HEADER;
    case 'dropped':
      return state.status === 'free' ? state : FREE_HEADER;
    default:
      return event satisfies never;
  }
}

/**
 * The document y to scroll to before using a header control on a phone, or
 * null when it is already on screen, missing, or in a wider window (where an
 * off-screen header control is a fault).
 */
export function headerScrollDocY(
  spot: HeaderSpot | null,
  view: { phone: boolean; scroll: PageScroll },
): number | null {
  if (!view.phone || spot?.target == null) return null;
  const { y } = spot.target.point;
  return onScreen(y, view.scroll) ? null : Math.max(0, y + view.scroll.y);
}

/** Safe starting point for a drag that hovers About: the left gutter on a phone, off every drawing. */
export const hoverOrigin = (view: { phone: boolean; wheelFrom: { x: number; y: number } }): { x: number; y: number } =>
  view.phone ? view.wheelFrom : DESKTOP_HOVER_ORIGIN;

/** Whether to scroll down first before leaving /crumbs on a phone so ways out are tried from a scrolled page too. */
export function shouldScrollDownBeforeLeave(
  view: { phone: boolean; scroll: PageScroll },
  owed: boolean,
  roll: number,
): boolean {
  if (!view.phone || view.scroll.max <= MIN_SCROLL_ROOM_PX || view.scroll.y >= 1) return false;
  return owed || roll < SCROLL_LEAVE_CHANCE;
}
