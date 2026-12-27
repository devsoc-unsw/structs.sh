// Scrolling to a control before clicking it, for the running, ending and
// playback generators (runActions.ts, endActions.ts, playActions.ts). On a
// phone the page is taller than the window, so a click the plan chose may lie
// off screen. When nothing is being reached, the plan's actions are taken; if
// one of them is a click off screen, one of them is chosen evenly, and when
// that is off screen it is kept (reach.ts) and the page is scrolled toward it
// by wheel turns on the left gutter, never on a drawing, until it can be
// clicked where it is now. The plan has already moved on when it returns a
// click, which is why the click is kept. A click on screen passes through as
// it is. On the desktop nothing is off screen, so the plan's actions pass
// through unchanged.
import type { ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { pickOne } from './crumbsChoice.ts';
import { click } from './crumbsNav.ts';
import { IDLE, onScreen, reachStep, reachTransition, turnTo, type PageScroll, type Reach } from './reach.ts';

/** What reaching needs to know of a state. */
export type ReachView = { scroll: PageScroll; wheelFrom: { x: number; y: number }; arrival: string | null; path: string };

let reach: Reach = IDLE;

/** A wheel turn on the gutter. */
const wheel = (view: ReachView, { way, distance }: { way: 'up' | 'down'; distance: number }): ActionTemplate => {
  const scroll = { origin: view.wheelFrom, distance };
  return way === 'up' ? { ScrollUp: scroll } : { ScrollDown: scroll };
};
/** The wheel turn that brings a place in the page (docY) toward the middle of the window. */
export const wheelTo = (view: ReachView, docY: number): ActionTemplate => wheel(view, turnTo(docY, view.scroll));

/** Names the page's arrival: a reload or leaving drops the kept click. */
const whereOf = (view: ReachView): string => `${view.path}:${view.arrival ?? 'away'}`;

/** The click target of an action, or null when it is no click. */
function targetOf(action: ActionTemplate): ClickTarget | null {
  if (typeof action !== 'object' || !('Click' in action)) return null;
  const { fingerprint, point: { x, y } } = action.Click;
  return typeof x === 'number' && typeof y === 'number' ? { fingerprint, point: { x, y } } : null;
}

const offScreen = (action: ActionTemplate, scroll: PageScroll): boolean => {
  const target = targetOf(action);
  return target !== null && !onScreen(target.point.y, scroll);
};

/** The plan's actions, with a click off screen reached by scrolling first. */
export function reaching(view: ReachView, next: () => ActionTemplate[]): ActionTemplate[] {
  reach = reachTransition(reach, { type: 'at', where: whereOf(view) });
  if (reach.status === 'idle') {
    const options = next();
    if (!options.some((action) => offScreen(action, view.scroll))) return options;
    const chosen = pickOne(options);
    const target = chosen === null ? null : targetOf(chosen);
    if (chosen === null || target === null || !offScreen(chosen, view.scroll)) return chosen === null ? ['Wait'] : [chosen];
    reach = reachTransition(reach, { type: 'wanted', target, scroll: view.scroll, where: whereOf(view) });
  }
  const step = reachStep(reach, view.scroll);
  switch (step.kind) {
    case 'free':
      return ['Wait'];
    case 'scroll':
      return [wheel(view, step)];
    case 'click':
      reach = reachTransition(reach, { type: 'dropped' });
      return [click(step.target)];
    default:
      return step satisfies never;
  }
}
