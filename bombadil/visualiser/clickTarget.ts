// Where Bombadil should click an element, shared by the shell, nav and phone
// actions so none of them import each other just for this. It registers no
// extractor, so any spec can use it without the visualiser's cells.
import { getFingerprint, type Fingerprint } from '@antithesishq/bombadil/browser';

export type ClickTarget = { fingerprint: Fingerprint; point: { x: number; y: number } };

/**
 * Whether a control is disabled. The UI SDK keeps disabled toolbar buttons
 * focusable, so it marks them with `aria-disabled` and `data-disabled` rather
 * than the `disabled` attribute.
 */
export function isDisabledControl(element: Element): boolean {
  return (
    element.hasAttribute('disabled') ||
    element.getAttribute('aria-disabled') === 'true' ||
    element.hasAttribute('data-disabled')
  );
}

/**
 * Where to click an element: its centre, if that is on screen and not
 * covered. A disabled control has none, unless `disabledToo` (to check that a
 * click on it does nothing).
 */
export function clickTarget(doc: Document, win: Window, element: Element, disabledToo = false): ClickTarget | null {
  if (!disabledToo && isDisabledControl(element)) return null;
  const style = win.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return null;
  if (parseFloat(style.opacity || '1') <= 0) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  if (x < 0 || y < 0 || x >= win.innerWidth || y >= win.innerHeight) return null;
  const hit = doc.elementFromPoint(x, y);
  if (!hit || (hit !== element && !element.contains(hit))) return null;
  return { fingerprint: getFingerprint(element), point: { x, y } };
}
