import { expect } from '@playwright/test';
import type { DebuggerPage } from './debugger-page';
import { drawingView } from './debugger-pan';

/** The parts of the drawing a user can see, and those more than 1px outside the svg. */
export type DrawingFit = { seen: string[]; outside: string[] };

/**
 * Each visible node's circle (as "node 3") and each visible name ("list"),
 * and which of them have their box more than 1px outside the svg's. Faded-out
 * groups from earlier steps stay in the svg at opacity 0 and are left out.
 */
export async function drawingFit({ visualiser }: DebuggerPage): Promise<DrawingFit> {
  return visualiser.locator('svg:has(circle)').evaluate((svg) => {
    const frame = svg.getBoundingClientRect();
    const isOutside = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.left < frame.left - 1 || box.top < frame.top - 1 || box.right > frame.right + 1 || box.bottom > frame.bottom + 1;
    };
    const seen: string[] = [];
    const outside: string[] = [];
    for (const group of svg.querySelectorAll('g')) {
      if (!group.checkVisibility({ opacityProperty: true })) continue;
      const circle = group.querySelector(':scope > circle');
      const text = group.querySelector(':scope > text');
      const parts: [string, Element][] = [];
      if (circle && text) parts.push([`node ${text.textContent}`, circle]);
      else if (text?.textContent?.trim()) parts.push([text.textContent.trim(), text]);
      for (const [name, element] of parts) {
        seen.push(name);
        if (isOutside(element)) outside.push(name);
      }
    }
    return { seen: seen.sort(), outside: outside.sort() };
  });
}

/** The viewBox and percent label once two reads 300ms apart agree: the locked view's 1.25s glide has ended. */
export async function settledDrawingView(debuggerPage: DebuggerPage) {
  let last = '';
  await expect.poll(async () => {
    const now = JSON.stringify(await drawingView(debuggerPage));
    const still = now === last;
    last = now;
    return still;
  }, { message: 'the debugger drawing\'s viewBox and label should come to rest', intervals: [300], timeout: 10_000 }).toBe(true);
  return drawingView(debuggerPage);
}
