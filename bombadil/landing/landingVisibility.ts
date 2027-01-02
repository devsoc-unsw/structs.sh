// Ancestor-aware control visibility check shared by landingDom.ts and Node tests.
// Imports no Bombadil browser runtime so Node can load it directly.
import { isShown } from '../shared/opacity.ts';

/** Whether `el` and all ancestors up to `root` are opaque/shown and `el` has a nonzero box. */
export function isControlVisible(el: Element, root: Element, win: Window): boolean {
  if (!isShown(el, root, win)) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}
