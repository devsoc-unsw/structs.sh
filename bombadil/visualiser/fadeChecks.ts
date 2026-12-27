// Pure rules for the fade-in of a loaded or generated drawing. Nothing here
// imports Bombadil, so Node can load it directly in fadeChecks.test.mjs;
// drawingHelpers.ts reads the page with them, fadeProperties.ts has the property.

/** `newest` is the highest svg.js animation number on the drawing's own timelines. */
export type DrawingFade =
  | { status: 'still' }
  | { status: 'fading'; page: number; newest: number };

/** The fade being watched, and when (ms) it was first seen. */
export type FadeWatch =
  | { status: 'still' }
  | { status: 'fading'; page: number; newest: number; since: number };

/**
 * Longest one fade may be seen for, in ms; a fade lasts 400ms. It has to stay
 * short, as a run redraws every second or two and so rarely leaves a stuck
 * fade alone for longer.
 */
export const FADE_LIMIT_MS = 1000;

/** What we read of a drawn node: svg.js adds `instance`, and `_timeline` once it is animated. */
export type AnimatedNode = {
  instance?: { _timeline?: { active?: () => boolean; _runnerIds?: number[] } };
};

/** Reads the fade from every node of the drawing. `page` identifies the page load. */
export function readFade(nodes: Iterable<AnimatedNode>, page: number): DrawingFade {
  let fading = false;
  let newest = -1;
  for (const node of nodes) {
    const timeline = node.instance?._timeline;
    if (typeof timeline?.active !== 'function' || !timeline.active()) continue;
    fading = true;
    newest = Math.max(newest, ...(timeline._runnerIds ?? []));
  }
  return fading ? { status: 'fading', page, newest } : { status: 'still' };
}

/**
 * The watch after seeing `seen` at `now`. Only a newer fade starts the clock
 * again: svg.js numbers animations upwards from each page load, while a lower
 * number means the newest part finished before an older one.
 */
export function watchFade(watch: FadeWatch, seen: DrawingFade, now: number): FadeWatch {
  if (seen.status === 'still') return seen;
  if (watch.status === 'still' || seen.page !== watch.page || seen.newest > watch.newest) {
    return { ...seen, since: now };
  }
  return watch;
}

/** Whether the watched fade has been seen for too long at `now`. */
export function isFadeStuck(watch: FadeWatch, now: number): boolean {
  return watch.status === 'fading' && now - watch.since > FADE_LIMIT_MS;
}
