/** The value the slider shows and steps from: tenths, with 0 and 100 kept for the very ends. */
export const shownProgress = (progress: number): number => {
  if (progress <= 0) return 0;
  if (progress >= 100) return 100;
  return Math.min(999, Math.max(1, Math.round(progress * 10))) / 10;
};

/** A press on the slider: the rail as it was then, and how far right of the thumb's middle it was, in pixels. */
export interface Grab {
  left: number;
  width: number;
  offset: number;
}

/**
 * A press on the thumb, which showed `shown`, or on the rail (null), where the thumb comes to the
 * pointer; null on a rail with no width, which has no places to drag to.
 */
export const grabAt = (
  clientX: number,
  { left, width }: { left: number; width: number },
  shown: number | null
): Grab | null =>
  width > 0
    ? { left, width, offset: shown === null ? 0 : clientX - (left + (shown / 100) * width) }
    : null;

/** Where a drag puts the slider, in tenths: the thumb keeps its distance to the pointer and stops at the rail's ends. */
export const draggedTo = (grab: Grab, clientX: number): number => {
  const percent = ((clientX - grab.offset - grab.left) / grab.width) * 100;
  return Math.min(1000, Math.max(0, Math.round(percent * 10))) / 10;
};

/** Follows the pressed pointer anywhere on the page until it is released; returns how to stop before that. */
export const followPointer = (
  page: Document,
  pointerId: number,
  onMove: (clientX: number) => void
): (() => void) => {
  const following = new AbortController();
  const stop = () => following.abort();
  const { signal } = following;
  const listen = (
    type: 'pointermove' | 'pointerup' | 'pointercancel',
    act: (e: PointerEvent) => void
  ) =>
    page.addEventListener(type, (event) => event.pointerId === pointerId && act(event), { signal });
  listen('pointermove', (event) => {
    // The mouse was released where the page could not see it.
    if (event.pointerType === 'mouse' && event.buttons === 0) stop();
    else onMove(event.clientX);
  });
  listen('pointerup', stop);
  listen('pointercancel', stop);
  return stop;
};
