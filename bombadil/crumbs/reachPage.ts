// Reads what a phone shows of /crumbs beyond the desktop (3a.8a): where a
// control can be clicked once scrolled to (reachTarget), how far the page is
// scrolled (pageScroll), the box round the drawings and the playback toolbar
// that Run scrolls into view (runnerBox), and where a wheel turn scrolls the
// page and never a drawing (gutterPoint). The score strip is stripPage.ts's.
// It imports nothing of the other /crumbs readers, so crumbsPage.ts can use
// it without a cycle. Class names are hashed by CSS modules, so parts are
// found by role, label and position. It registers no extractor.
import { getFingerprint } from '@antithesishq/bombadil/browser';
import { clickTarget, isDisabledControl, type ClickTarget } from '../visualiser/clickTarget.ts';
import { reachable, type PageScroll } from './reach.ts';
import { STRIP_WIDTH } from './stripChecks.ts';

/** The drawings' stages; keyPage.ts and the camera and mouse specs read them too. */
export const DRAWINGS = 'main [aria-roledescription="drawing"]';
const TOOLBAR = 'main [role="toolbar"][aria-label="Playback"]';

/** The page's vertical scroll now. */
export function pageScroll(win: Window): PageScroll {
  const root = win.document.scrollingElement ?? win.document.documentElement;
  return { y: win.scrollY, max: Math.max(0, root.scrollHeight - win.innerHeight), height: win.innerHeight };
}

/** Whether a point off screen, above or below the window, can be scrolled to. Only on a phone: in a wider window the game fits, so what is off screen is a fault. */
export const scrollsTo = (win: Window, x: number, y: number): boolean =>
  win.innerWidth <= STRIP_WIDTH && (y < 0 || y >= win.innerHeight) && x >= 0 && x < win.innerWidth && reachable(y, pageScroll(win));

/**
 * Where to click an element: what clickTarget gives when its centre is on
 * screen; when it is only above or below the window, still displayed, wide
 * and high, within the window's width, and reachable by scrolling, its centre
 * off screen (what covers it can only be told once it is on screen); else null.
 * Only on a phone (scrollsTo). A disabled one only with `disabledToo`.
 */
export function reachTarget(doc: Document, win: Window, el: Element, disabledToo = false): ClickTarget | null {
  const target = clickTarget(doc, win, el, disabledToo);
  if (target !== null) return target;
  if (!disabledToo && isDisabledControl(el)) return null;
  const style = win.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') <= 0) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  return scrollsTo(win, x, y) ? { fingerprint: getFingerprint(el), point: { x, y } } : null;
}

/** The box round the drawing(s) and the playback toolbar, in the window, or null when there is none. */
export function runnerBox(doc: Document): { top: number; bottom: number } | null {
  const toolbar = doc.querySelector(TOOLBAR);
  const drawings = Array.from(doc.querySelectorAll(DRAWINGS));
  if (toolbar === null || drawings.length === 0) return null;
  let runner: Element | null = toolbar.parentElement;
  while (runner !== null && !drawings.every((drawing) => runner?.contains(drawing))) runner = runner.parentElement;
  if (runner === null) return null;
  const { top, bottom } = runner.getBoundingClientRect();
  return { top, bottom };
}

/** The boxes of the drawings now, so a wheel turn of the next state can be told apart. */
export const drawingBoxes = (doc: Document): { left: number; top: number; right: number; bottom: number }[] =>
  Array.from(doc.querySelectorAll(DRAWINGS), (drawing) => {
    const { left, top, right, bottom } = drawing.getBoundingClientRect();
    return { left, top, right, bottom };
  });

/** Where a wheel turn scrolls the page and never a drawing: the left gutter, half way down, moved up or down when a drawing is there. */
export function gutterPoint(doc: Document, win: Window): { x: number; y: number } {
  const h = win.innerHeight;
  const ys = [h / 2, h / 3, (2 * h) / 3, h / 6, (5 * h) / 6].map(Math.round);
  const y = ys.find((at) => doc.elementFromPoint(6, at)?.closest(DRAWINGS) == null) ?? ys[0];
  return { x: 6, y };
}
