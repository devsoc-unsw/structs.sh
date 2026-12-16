import { expect, type Locator, type Page } from '@playwright/test';

/** How the page header fits the viewport, from `HeaderVariantPicker.layout`. */
export interface HeaderPickerLayout {
  headerOverflowPx: number;
  pageOverflowPx: number;
  pickerRight: number;
  viewportWidth: number;
  overflowing: string[];
  /** How far the picker's content (its radios, a checked one included) sticks out of the picker's own box. */
  pickerOverflowPx: number;
}

/** Where real Tab presses from the brand link go in the page header, from `HeaderVariantPicker.tabOrder`. */
export interface HeaderTabOrder {
  /** The label of each header control Tab focused, in order, starting with the brand link. */
  labels: string[];
  /** Each Tab press that moved focus up to a control drawn on a row above the one it left, one sentence each. */
  problems: string[];
}

/** The focused header control's label and how high it's drawn. */
type FocusedControl = { label: string; top: number; bottom: number };

const BRAND_NAME = 'structs.sh home';
const MAX_HEADER_TABS = 25;

/**
 * The shared variant picker in a visualiser's page header (the `<header>` landmark, role `banner`): a radio group
 * named `pickerName` whose radios are named `optionNames`. Only this file knows the header's markup.
 */
export class HeaderVariantPicker {
  constructor(
    readonly page: Page,
    readonly pickerName: string,
    readonly optionNames: readonly string[],
  ) {}

  private get header(): Locator {
    return this.page.getByRole('banner');
  }

  private get picker(): Locator {
    return this.header.getByRole('radiogroup', { name: this.pickerName, exact: true });
  }

  private radio(name: string): Locator {
    return this.picker.getByRole('radio', { name, exact: true });
  }

  private async expectPicker(context: string): Promise<void> {
    const radios = this.optionNames.map((name) => `"${name}"`).join(' and ');
    await expect(
      this.picker,
      `${context}: the page header (the <header> landmark) should show the shared variant picker: a radio group named "${this.pickerName}" with the radios ${radios}. Header pickers found: ${JSON.stringify(await this.pickers())}`,
    ).toBeVisible();
  }

  /** The names of the picker's options, in page order. */
  async options(context: string): Promise<string[]> {
    await this.expectPicker(context);
    return this.picker.getByRole('radio').evaluateAll((radios) =>
      radios.map((radio) => (radio.getAttribute('aria-label') ?? radio.textContent ?? '').replace(/\s+/g, ' ').trim()),
    );
  }

  /** The name of the option whose radio is checked, or null when none is. */
  async pickedOption(context: string): Promise<string | null> {
    await this.expectPicker(context);
    for (const name of this.optionNames) {
      const radio = this.radio(name);
      if ((await radio.count()) > 0 && (await radio.isChecked())) return name;
    }
    return null;
  }

  /** Chooses the option named `name`. */
  async chooseOption(name: string, context: string): Promise<void> {
    await this.expectPicker(context);
    const radio = this.radio(name);
    await expect(radio, `${context}: the "${this.pickerName}" picker should offer a radio named "${name}"`).toBeVisible();
    await radio.click();
  }

  /**
   * How far the page header and the page stick out sideways once the picker shows, in whole pixels (0 or less
   * when nothing does), the picker's right edge, the viewport's width, and the outermost visible, unclipped
   * header elements whose right edge passes the viewport, as `tag.class "text" right=…`. Also how far the
   * picker's radios stick out of the picker.
   */
  async layout(context: string): Promise<HeaderPickerLayout> {
    await this.expectPicker(context);
    for (const name of this.optionNames) {
      await expect(this.radio(name), `${context}: the "${this.pickerName}" picker's "${name}" radio should be visible`).toBeVisible();
    }
    const picker = await this.picker.elementHandle();
    return this.header.evaluate((header, pickerEl): HeaderPickerLayout => {
      const viewportWidth = window.innerWidth;
      const right = header.getBoundingClientRect().right;
      const page = document.documentElement;
      const past = (el: Element) => el.getBoundingClientRect().right > viewportWidth + 0.5;
      const clipped = (el: Element) => {
        for (let up = el.parentElement; up && up !== header; up = up.parentElement) {
          if (getComputedStyle(up).overflowX !== 'visible' && !past(up)) return true;
        }
        return false;
      };
      const overflowing = Array.from(header.querySelectorAll<HTMLElement>('*'))
        .filter((el) => el instanceof HTMLElement && past(el) && el.checkVisibility() && !clipped(el))
        .filter((el, _, all) => !all.includes(el.parentElement as HTMLElement))
        .map((el) => {
          const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
          return `${el.tagName.toLowerCase()}${el.classList[0] ? `.${el.classList[0]}` : ''} "${text}" right=${Math.round(el.getBoundingClientRect().right)}`;
        });
      return {
        headerOverflowPx: Math.ceil(Math.max(header.scrollWidth - header.clientWidth, right - viewportWidth)),
        pageOverflowPx: page.scrollWidth - page.clientWidth,
        pickerRight: pickerEl ? pickerEl.getBoundingClientRect().right : Infinity,
        viewportWidth,
        overflowing,
        pickerOverflowPx: pickerEl ? Math.ceil(pickerEl.scrollWidth - pickerEl.clientWidth) : Infinity,
      };
    }, picker);
  }

  private get brand(): Locator {
    return this.header.getByRole('link', { name: BRAND_NAME, exact: true });
  }

  /** The focused element's label and box when it's inside the page header, or null when focus is outside it. */
  private async readFocusedControl(): Promise<FocusedControl | null> {
    return this.header.evaluate((header): FocusedControl | null => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !header.contains(active)) return null;
      const box = active.getBoundingClientRect();
      const label = active.getAttribute('aria-label') ?? active.textContent ?? '';
      return { label: label.replace(/\s+/g, ' ').trim(), top: box.top, bottom: box.bottom };
    });
  }

  /** The label of the focused header control, or null when focus is outside the header (dropped to <body>, say). */
  async focusedControl(): Promise<string | null> {
    return (await this.readFocusedControl())?.label ?? null;
  }

  private async focusBrand(context: string): Promise<FocusedControl> {
    await expect(this.brand, `${context}: the page header should show the "${BRAND_NAME}" link`).toBeVisible();
    await this.brand.focus();
    const focused = await this.readFocusedControl();
    if (!focused) throw new Error(`${context}: focusing the "${BRAND_NAME}" link should put focus inside the page header, but it's outside`);
    return focused;
  }

  /**
   * Focuses the "structs.sh home" link and presses Tab (at most 25 times) until focus leaves the page header,
   * recording each control focused and each press that moved focus up to a row drawn above the one it left.
   */
  async tabOrder(context: string): Promise<HeaderTabOrder> {
    let prev = await this.focusBrand(context);
    const labels = [prev.label];
    const problems: string[] = [];
    for (let presses = 1; presses <= MAX_HEADER_TABS; presses++) {
      await this.page.keyboard.press('Tab');
      const next = await this.readFocusedControl();
      if (!next) return { labels, problems };
      labels.push(next.label);
      if (next.bottom <= prev.top + 2)
        problems.push(
          `Tab from "${prev.label}" (top=${Math.round(prev.top)}px) moved up to "${next.label}" (top=${Math.round(next.top)}px, bottom=${Math.round(next.bottom)}px), a row above it`,
        );
      prev = next;
    }
    problems.push(`after ${MAX_HEADER_TABS} Tab presses from "${BRAND_NAME}" focus was still inside the page header (on "${prev.label}")`);
    return { labels, problems };
  }

  /** Focuses the "structs.sh home" link and presses Tab until the checked radio in the picker has focus. */
  async tabToCheckedOption(context: string): Promise<void> {
    await this.expectPicker(context);
    const labels = [(await this.focusBrand(context)).label];
    const onChecked = () =>
      this.picker.evaluate((group) => {
        const active = document.activeElement;
        return !!active && group.contains(active) && (active.getAttribute('aria-checked') === 'true' || (active as HTMLInputElement).checked === true);
      });
    for (let presses = 1; presses <= MAX_HEADER_TABS; presses++) {
      await this.page.keyboard.press('Tab');
      if (await onChecked()) return;
      const focused = await this.focusedControl();
      if (focused === null)
        throw new Error(`${context}: Tab from "${BRAND_NAME}" left the page header without reaching the checked radio in "${this.pickerName}"; it focused ${JSON.stringify(labels)}`);
      labels.push(focused);
    }
    throw new Error(`${context}: ${MAX_HEADER_TABS} Tab presses from "${BRAND_NAME}" never reached the checked radio in "${this.pickerName}"; they focused ${JSON.stringify(labels)}`);
  }

  /**
   * After a resize, waits for the picker to sit on the brand link's row (`inline`: its top above the brand's
   * bottom - 2px) or on a row below it (`below`: its top at or under the brand's bottom - 2px).
   */
  async waitForRow(position: 'inline' | 'below', context: string): Promise<void> {
    await this.expectPicker(context);
    const where = position === 'below' ? `on a row below the "${BRAND_NAME}" link` : `on the "${BRAND_NAME}" link's row`;
    const row = async () => {
      const [picker, brand] = [await this.picker.boundingBox(), await this.brand.boundingBox()];
      if (!picker || !brand) return { row: 'not drawn', pickerTop: picker?.y ?? null, brandBottom: brand ? brand.y + brand.height : null };
      const brandBottom = brand.y + brand.height;
      return { row: picker.y >= brandBottom - 2 ? 'below' : 'inline', pickerTop: Math.round(picker.y), brandBottom: Math.round(brandBottom) };
    };
    await expect.poll(row, { message: `${context}: the "${this.pickerName}" picker should sit ${where}` }).toMatchObject({ row: position });
  }

  /** Each radio group or combobox in the page header, as `role "name"`: the variant pickers it shows. */
  async pickers(): Promise<string[]> {
    const found: string[] = [];
    for (const role of ['radiogroup', 'combobox'] as const) {
      for (const picker of await this.header.getByRole(role).all()) {
        const snapshot = await picker.ariaSnapshot();
        found.push(`${role} ${snapshot.match(/"([^"]*)"/)?.[0] ?? '(unnamed)'}`);
      }
    }
    return found;
  }
}
