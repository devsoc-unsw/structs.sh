/**
 * The page-side watch behind the About Structs CRUMBS tooltip checks in `crumbs-about.ts`: it times
 * the tooltip's opening and sees whether it ever hides, inside the page, so Playwright's own waits
 * and round trips don't count.
 */

/** Text that identifies the About tooltip among any other tooltips on the page. */
export const ABOUT_TOOLTIP_MARKER = 'Coding Riddles Using/Manipulating Basic Structures';
export const ABOUT_WATCH_KEY = '__crumbsAboutWatch';

/** What the page saw of the info button and its tooltip, in `performance.now()` milliseconds. */
export type AboutWatch = {
  /** When the pointer first entered the button. */
  buttonEnteredAt: number | null;
  /** When the tooltip was first visible. */
  shownAt: number | null;
  /** When the tooltip was first seen hidden again after `shownAt`. */
  hiddenAt: number | null;
  /** When the pointer first went over anything inside the tooltip. */
  tooltipEnteredAt: number | null;
  /** Animation frames since `tooltipEnteredAt`. */
  framesOnTooltip: number;
};

/**
 * Runs in the page (via `evaluate` on the info button): records when the pointer enters the
 * button, and checks on every DOM change and every animation frame whether a visible
 * role="tooltip" holding `marker` is shown. Self-contained, because Playwright serialises it.
 */
export function watchAboutTooltip(button: Element, { key, marker }: { key: string; marker: string }): void {
  const watch: AboutWatch = { buttonEnteredAt: null, shownAt: null, hiddenAt: null, tooltipEnteredAt: null, framesOnTooltip: 0 };
  (window as unknown as Record<string, AboutWatch>)[key] = watch;
  const shown = () =>
    Array.from(document.querySelectorAll('[role="tooltip"]')).some(
      (el) => (el.textContent ?? '').includes(marker) && el.checkVisibility(),
    );
  const check = () => {
    const now = performance.now();
    const visible = shown();
    if (visible && watch.shownAt === null) watch.shownAt = now;
    if (!visible && watch.shownAt !== null && watch.hiddenAt === null) watch.hiddenAt = now;
  };
  button.addEventListener('pointerenter', () => {
    if (watch.buttonEnteredAt === null) watch.buttonEnteredAt = performance.now();
  });
  document.addEventListener(
    'pointerover',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest('[role="tooltip"]') : null;
      if (target && (target.textContent ?? '').includes(marker) && watch.tooltipEnteredAt === null) {
        watch.tooltipEnteredAt = performance.now();
      }
    },
    true,
  );
  new MutationObserver(check).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  const frame = () => {
    check();
    if (watch.tooltipEnteredAt !== null) watch.framesOnTooltip += 1;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
