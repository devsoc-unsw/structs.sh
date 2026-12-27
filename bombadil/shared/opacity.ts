// Whether part of the page, above all of an svg drawing, shows. svg.js leaves
// faded elements in the DOM at opacity 0, so visibility is read from computed
// opacity. Shared by the visualiser and crumbs extractors; it registers no
// extractor.

/**
 * Above this an element counts as shown. At `complete` VisualiserController is
 * within 1ms of the end of a 500ms fade, so faded elements sit at opacity
 * <= 0.002 while shown ones sit at 1.
 */
export const OPACITY_VISIBLE = 0.05;

/**
 * How strongly `el` shows inside `root`, from 0 to 1; `root` itself does not
 * count. Pass the svg to ignore its own `opacity: 0`, which only means the
 * stage camera has not fitted yet, or the body to ask what is really seen.
 */
export function effectiveOpacity(el: Element, root: Element, win: Window): number {
  let value = 1;
  for (let node: Element | null = el; node && node !== root; node = node.parentElement) {
    const style = win.getComputedStyle(node);
    if (style.display === 'none') return 0;
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return 0;
    const opacity = Number(style.opacity);
    value *= Number.isFinite(opacity) ? opacity : 1;
  }
  return value;
}

export const isShown = (el: Element, root: Element, win: Window): boolean =>
  effectiveOpacity(el, root, win) > OPACITY_VISIBLE;
