// Guided Bombadil actions a phone viewport needs on top of the shell's own:
// scrolling the page vertically (the workspace stacks taller than 844px) and,
// once the header collapses (<= 560px), opening StructureNav's More menu to
// reach the Dark mode item that replaces the header's toggle.
import { actions, extract, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import { isAriaHidden, OPEN_MENU, STRUCTURE_NAV } from './chromeExtractors.ts';
import { clickTarget, type ClickTarget } from './clickTarget.ts';
import { SELECTORS } from './extractors.ts';

type Point = { x: number; y: number };

/** Whether the page scrolls, and from where a wheel can scroll it without zooming the stage. */
type PageScrollState =
  | { kind: 'fixed' }
  | { kind: 'scrollable'; origin: Point; canScrollDown: boolean; canScrollUp: boolean };

/** Leeway for sub-pixel scroll positions. */
const SCROLL_SLACK_PX = 2;
const SCROLL_DISTANCE_PX = 320;

/**
 * Points to wheel from: the left and right page gutters first (the 12px phone
 * padding never sits over the stage column or the scrollable code listing),
 * then bottom centre and top centre as fallbacks.
 */
function scrollOriginCandidates(win: Window): Point[] {
  return [
    { x: 6, y: Math.round(win.innerHeight / 2) },
    { x: Math.max(1, win.innerWidth - 6), y: Math.round(win.innerHeight / 2) },
    { x: Math.round(win.innerWidth / 2), y: Math.max(1, win.innerHeight - 32) },
    { x: Math.round(win.innerWidth / 2), y: 24 },
  ];
}

const pageScrollState = extract((state): PageScrollState => {
  const doc = state.document;
  const win = state.window;
  const root = doc.scrollingElement ?? doc.documentElement;
  const maxScroll = Math.max(0, root.scrollHeight - win.innerHeight);
  if (maxScroll <= SCROLL_SLACK_PX) return { kind: 'fixed' };
  // Stage zooms on wheel events, so a scroll must never start over the drawing.
  const origin = scrollOriginCandidates(win).find(
    ({ x, y }) => doc.elementFromPoint(x, y)?.closest(SELECTORS.drawing) === null,
  );
  if (!origin) return { kind: 'fixed' };
  return {
    kind: 'scrollable',
    origin,
    canScrollDown: win.scrollY < maxScroll - SCROLL_SLACK_PX,
    canScrollUp: win.scrollY > SCROLL_SLACK_PX,
  };
});

/** Scroll the page down or up by a screenful-ish, from a point off the drawing. */
export const pageScrollActions = actions(() => {
  const scroll = pageScrollState.current;
  if (scroll.kind === 'fixed') return [];
  const { origin } = scroll;
  const scrolls: ActionTemplate[] = [];
  if (scroll.canScrollDown) scrolls.push({ ScrollDown: { origin, distance: SCROLL_DISTANCE_PX } });
  if (scroll.canScrollUp) scrolls.push({ ScrollUp: { origin, distance: SCROLL_DISTANCE_PX } });
  return scrolls;
});

type CollapsedHeaderTargets = {
  moreButtons: ClickTarget[];
  themeMenuItems: ClickTarget[];
  hasOpenMenu: boolean;
};

/** The collapsed header's More button, and the Dark mode item in an open menu. */
const collapsedHeaderTargets = extract((state): CollapsedHeaderTargets => {
  const doc = state.document;
  const targetsOf = (selector: string): ClickTarget[] => {
    const targets: ClickTarget[] = [];
    for (const element of Array.from(doc.querySelectorAll(selector))) {
      if (isAriaHidden(element)) continue;
      const target = clickTarget(doc, state.window, element);
      if (target) targets.push(target);
    }
    return targets;
  };
  const collapsed = doc.querySelector('button[aria-label="Dark mode"]') === null;
  return {
    moreButtons: collapsed ? targetsOf(`${STRUCTURE_NAV} button`) : [],
    themeMenuItems: targetsOf(`${OPEN_MENU} [role="menuitemcheckbox"]`),
    hasOpenMenu: doc.querySelector(OPEN_MENU) !== null,
  };
});

const clicksOn = (pick: (targets: CollapsedHeaderTargets) => ClickTarget[]) =>
  actions(() =>
    pick(collapsedHeaderTargets.current).map(
      ({ fingerprint, point }): ActionTemplate => ({ Click: { fingerprint, point } }),
    ),
  );

const ESCAPE: ActionTemplate = { PressKey: { code: 27 } };

/** Open the collapsed header's More menu (only when the Dark mode toggle is gone). */
export const collapsedMoreButtonActions = clicksOn((t) => t.moreButtons);

/** Whether a menu, such as the collapsed More menu, is open. */
export const collapsedMenuOpen = () => {
  const targets = collapsedHeaderTargets.current;
  return targets.hasOpenMenu || targets.themeMenuItems.length > 0;
};

/**
 * In an open menu, toggle Dark mode or close it. The Dark mode item keeps the
 * menu open (`closeOnSelect={false}`), so Escape closes it again, and topic
 * links are never clicked so single-topic specs stay on their topic.
 */
export const collapsedMenuActions = weighted([
  [6, clicksOn((t) => t.themeMenuItems)],
  [4, ESCAPE],
]);
