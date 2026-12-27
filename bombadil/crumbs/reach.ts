// Scrolling to a control before clicking it on a phone (3a.8a), as a pure
// reducer for the generators (reachActions.ts). At 390×844 the page is taller
// than the window, so a slot, Run, Skip, Share, the Speed menu or Go back may
// lie above or below it. A click wanted there is kept with its place in the
// page (docY), and each step scrolls toward it, aiming to put it in the middle
// of the window, until it is on screen; then it is clicked where it is now.
// runnerDifference tells whether the client brought the drawings and the
// playback toolbar into view on Run. Unit tested in Node.
import type { ClickTarget } from '../visualiser/clickTarget.ts';

/** The page's vertical scroll: where it is, how far down it goes, the window's height. */
export type PageScroll = { y: number; max: number; height: number };

export type Reach =
  | { status: 'idle' }
  /** A click is wanted at a point off screen; docY is its place in the page, and `where` names the page's arrival it was chosen on. */
  | { status: 'scrolling'; target: ClickTarget; docY: number; where: string };

export type ReachEvent =
  /** The generator chose this click; its point.y is relative to the window as it is scrolled now. */
  | { type: 'wanted'; target: ClickTarget; scroll: PageScroll; where: string }
  /** The page is at this arrival: a click chosen on another is dropped. */
  | { type: 'at'; where: string }
  /** The click was made, or is wanted no more. */
  | { type: 'dropped' };

export const IDLE: Reach = { status: 'idle' };

export function reachTransition(state: Reach, event: ReachEvent): Reach {
  switch (event.type) {
    case 'wanted':
      return { status: 'scrolling', target: event.target, docY: event.target.point.y + event.scroll.y, where: event.where };
    case 'at':
      return state.status === 'idle' || state.where === event.where ? state : IDLE;
    case 'dropped':
      return state.status === 'idle' ? state : IDLE;
    default:
      return event satisfies never;
  }
}

/** Whether a place in the window (y) is on screen. */
export const onScreen = (y: number, scroll: PageScroll): boolean => y >= 0 && y < scroll.height;

/** Whether scrolling can bring a place in the window (y) on screen, or it is there. */
export const reachable = (y: number, scroll: PageScroll): boolean => y + scroll.y >= 0 && y + scroll.y < scroll.max + scroll.height;

export type ReachStep =
  | { kind: 'free' }
  | { kind: 'scroll'; way: 'up' | 'down'; distance: number }
  | { kind: 'click'; target: ClickTarget };

/** The wheel turn that brings a place in the page (docY) toward the middle of the window. */
export function turnTo(docY: number, scroll: PageScroll): { way: 'up' | 'down'; distance: number } {
  const middle = Math.min(scroll.max, Math.max(0, docY - scroll.height / 2));
  return { way: docY - scroll.y < 0 ? 'up' : 'down', distance: Math.max(1, Math.round(Math.abs(middle - scroll.y))) };
}

/** What to do next: nothing wanted, scroll toward the wanted place, or click it now that it is on screen. */
export function reachStep(state: Reach, scroll: PageScroll): ReachStep {
  switch (state.status) {
    case 'idle':
      return { kind: 'free' };
    case 'scrolling': {
      const y = state.docY - scroll.y;
      if (onScreen(y, scroll)) return { kind: 'click', target: { fingerprint: state.target.fingerprint, point: { x: state.target.point.x, y } } };
      return { kind: 'scroll', ...turnTo(state.docY, scroll) };
    }
    default:
      return state satisfies never;
  }
}

/** Slack for the runner's ends, in px. */
const RUNNER_SLACK_PX = 1;

/** Why the runner is not in view, or null: the client scrolls it there on Run. */
export function runnerDifference(runner: { top: number; bottom: number } | null, scroll: PageScroll): string | null {
  if (runner === null || runner.bottom - runner.top > scroll.height) return null;
  if (runner.top >= -RUNNER_SLACK_PX && runner.bottom <= scroll.height + RUNNER_SLACK_PX) return null;
  const at = (n: number): string => String(Math.round(n));
  return `the runner lies from ${at(runner.top)} to ${at(runner.bottom)}, not within the window's ${at(scroll.height)}`;
}
