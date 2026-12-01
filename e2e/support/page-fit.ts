import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Layout and text checks that more than one page object uses: whether the page
 * scrolls sideways, whether a box stays inside the viewport, and which
 * characters of a line are drawn bold.
 */

export type Box = { left: number; top: number; right: number; bottom: number };

export const showBox = (b: Box) =>
  `(x ${Math.round(b.left)}..${Math.round(b.right)}, y ${Math.round(b.top)}..${Math.round(b.bottom)})`;

/** Where `locator` is drawn, in viewport coordinates; throws, naming `context`, when it isn't drawn. */
export async function boxOf(locator: Locator, context: string): Promise<Box> {
  const b = await locator.boundingBox();
  if (!b) throw new Error(`${context}: could not measure ${locator.toString()} (it isn't drawn)`);
  return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height };
}

/** Asserts the current document has no horizontal overflow. */
export async function expectNoHorizontalOverflow(page: Page, context: string): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    scrollWidth,
    `${context}: page should fit without horizontal overflow; expected document scrollWidth <= clientWidth ${clientWidth}, got scrollWidth ${scrollWidth}`,
  ).toBeLessThanOrEqual(clientWidth);
}

/**
 * One sentence per edge of `box` past the left or right edge of a viewport `viewportWidth` wide
 * (allowing 1px for rounding), or [] when it fits sideways. `label` names the box.
 */
export function sidewaysOutside(label: string, box: Box, viewportWidth: number): string[] {
  const problems: string[] = [];
  if (box.left < -1) problems.push(`${label} at ${showBox(box)} starts left of the viewport (x < 0)`);
  if (box.right > viewportWidth + 1) {
    problems.push(`${label} at ${showBox(box)} ends past the ${viewportWidth}px viewport's right edge`);
  }
  return problems;
}

/** A line's visible text and which of its characters are drawn bold. */
export type BoldLook = {
  /** The line's visible text (innerText), whitespace-normalised. */
  text: string;
  /** The characters drawn at font-weight 700 or more, in reading order. */
  bold: string;
  /** Every non-space character with its computed font-weight, for failure messages. */
  weights: string;
};

/**
 * The visible text of `line`, and which of its characters are drawn bold. Reads the computed
 * font-weight of the element holding each visible character, so it doesn't depend on the markup used.
 */
export async function boldLook(line: Locator): Promise<BoldLook> {
  return line.evaluate((el) => {
    let bold = '';
    const weights: string[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !parent.checkVisibility()) continue;
      const weight = parseInt(getComputedStyle(parent).fontWeight, 10);
      for (const ch of node.textContent ?? '') {
        if (!ch.trim()) continue;
        weights.push(`${ch}:${weight}`);
        if (weight >= 700) bold += ch;
      }
    }
    return { text: (el as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), bold, weights: weights.join(' ') };
  });
}
