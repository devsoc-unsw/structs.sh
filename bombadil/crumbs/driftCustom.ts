// Custom action for switching the native `<select aria-label="Operation">`
// inside OperationBuilder (3c.1). Headless Chromium CDP does not reliably drive
// native OS select popups via Click, so this sets the React-controlled select
// value and dispatches a bubbling change event.
import { registerCustomAction } from '@antithesishq/bombadil/browser';

export const SET_DRIFT_KIND = 'setDriftKind';

/** Selects `'insert'` or `'delete'` in OperationBuilder's Operation `<select>`. */
export const setDriftKind = registerCustomAction(
  SET_DRIFT_KIND,
  async (doc: Document, _win: Window, kind: 'insert' | 'delete') => {
    const select = doc.querySelector<HTMLSelectElement>('main select[aria-label="Operation"]');
    if (!select || select.disabled || select.value === kind) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    setter?.call(select, kind);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  },
);
