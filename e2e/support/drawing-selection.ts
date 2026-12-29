import { expect, type Locator, type Page } from '@playwright/test';
import { StageGeometry } from './stage-geometry';

/** A point in the viewport, in CSS pixels. */
export type Point = { x: number; y: number };

/** A drawn number's text, where it is in the viewport. */
export interface DrawnNumber {
  value: string;
  x: number;
  y: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The text lies wholly inside the stage's box. */
  inside: boolean;
}

/** What a drag did: the drawn numbers the player sees selected after it, and how far the pressed spot of the drawing moved. */
export interface DragResult {
  selected: string[];
  /** All the text selected on the page (`getSelection().toString()`), for failure messages. */
  text: string;
  /** How far the drawn numbers moved, in CSS pixels (the largest move of any of them; a number no longer drawn counts as Infinity). */
  panned: number;
}

/** The drawn numbers of a stage that are shown, inside it or not. Passed to `evaluate`, so it must be self-contained. */
function readNumbers(app: Element): DrawnNumber[] {
  const box = app.getBoundingClientRect();
  return Array.from(app.querySelectorAll('svg text'))
    .filter((text) => /^-?\d+$/.test(text.textContent?.trim() ?? '') && text.checkVisibility({ opacityProperty: true }))
    .map((text) => {
      const b = text.getBoundingClientRect();
      const inside = b.left >= box.left && b.right <= box.right && b.top >= box.top && b.bottom <= box.bottom;
      return { value: text.textContent?.trim() ?? '', x: b.x + b.width / 2, y: b.y + b.height / 2, left: b.left, right: b.right, top: b.top, bottom: b.bottom, inside };
    })
    .filter((n) => n.right > n.left)
    .sort((a, b) => a.x - b.x || a.y - b.y);
}

/**
 * The drawn numbers whose text the player sees highlighted. Measured in Chromium: for text with
 * `user-select: none` a selection's range still intersects it (`intersectsNode`, `getClientRects`) and the
 * selection's type stays `Range`, but nothing is painted, and `Selection.toString()` leaves that text out. So a
 * number counts as selected when the selection cut down to its text gives a non-empty `Selection.toString()`.
 * The selection is put back as it was. Passed to `evaluate`, so it must be self-contained.
 */
function readSelected(app: Element): string[] {
  const selection = getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return [];
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  const ranges = Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneRange());
  const seen: string[] = [];
  for (const text of Array.from(app.querySelectorAll('svg text'))) {
    const value = text.textContent?.trim() ?? '';
    if (!/^-?\d+$/.test(value)) continue;
    const shows = ranges.some((range) => {
      if (!range.intersectsNode(text)) return false;
      const part = document.createRange();
      part.selectNodeContents(text);
      if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) part.setStart(range.startContainer, range.startOffset);
      if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) part.setEnd(range.endContainer, range.endOffset);
      if (part.collapsed) return false;
      selection.removeAllRanges();
      selection.addRange(part);
      return selection.toString().trim() !== '';
    });
    if (shows) seen.push(value);
  }
  selection.removeAllRanges();
  if (anchorNode && focusNode) selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
  return seen;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Text selection on and around a stage's drawing (B60): pressing the mouse on a drawing and panning it, or
 * dragging onto it from beside it, must leave none of its numbers highlighted. Works on /crumbs and the
 * visualiser pages, whose stages are elements with `role="application"` and `aria-roledescription="drawing"`.
 */
export class DrawingSelection {
  private readonly geometry: StageGeometry;

  constructor(
    readonly page: Page,
    private readonly index = 0,
  ) {
    this.geometry = new StageGeometry(page, index);
  }

  private get stage(): Locator {
    return this.page.locator('[role="application"][aria-roledescription="drawing"]').nth(this.index);
  }

  /** The drawn numbers on screen inside the stage, left to right. */
  async numbers(context: string): Promise<DrawnNumber[]> {
    await expect(this.stage, `${context}: the page should draw a stage`).toBeVisible();
    const numbers = (await this.stage.evaluate(readNumbers)).filter((n) => n.inside);
    expect(numbers.length, `${context}: the stage should draw some numbers inside it`).toBeGreaterThan(0);
    return numbers;
  }

  /** The drawn number `value`, which must be on screen inside the stage. */
  async number(value: string, context: string): Promise<DrawnNumber> {
    const numbers = await this.numbers(context);
    const found = numbers.find((n) => n.value === value);
    expect(found, `${context}: ${value} should be drawn inside the stage; drawn there: ${numbers.map((n) => n.value).join(', ')}`).toBeDefined();
    return found as DrawnNumber;
  }

  /** A point on the stage just inside its `side` edge, at height `y`. */
  async stageEdge(side: 'left' | 'right', y: number): Promise<Point> {
    const box = await this.box();
    return { x: side === 'left' ? box.x + 8 : box.x + box.width - 8, y };
  }

  /** The stage's box in the viewport. */
  async box(): Promise<{ x: number; y: number; width: number; height: number }> {
    await this.stage.scrollIntoViewIfNeeded();
    const box = await this.stage.boundingBox();
    if (!box) throw new Error('the stage has no bounding box');
    return box;
  }

  /** The drawn numbers the player sees highlighted now. */
  selected(): Promise<string[]> {
    return this.stage.evaluate(readSelected);
  }

  /** All the text selected on the page. */
  selectedText(): Promise<string> {
    return this.page.evaluate(() => getSelection()?.toString() ?? '');
  }

  /** Drops any selection, fits the drawing again (the stage's `0` key) and waits for it to stand still. */
  async refit(context: string): Promise<void> {
    await this.page.evaluate(() => getSelection()?.removeAllRanges());
    await this.stage.focus();
    await this.page.keyboard.press('0');
    await this.geometry.settled(`${context}, refitting the drawing with the 0 key`);
    await this.page.evaluate(() => getSelection()?.removeAllRanges());
  }

  /** Presses the mouse at `from`, moves to `to` in a few steps and releases; then reads what is selected and how far the drawing moved. */
  async drag(from: Point, to: Point, context: string): Promise<DragResult> {
    const before = await this.numbers(`${context}, before the drag`);
    await this.page.mouse.move(from.x, from.y);
    await this.page.mouse.down();
    await this.page.mouse.move(to.x, to.y, { steps: 4 });
    await this.page.mouse.up();
    await this.geometry.settled(`${context}, after the drag`);
    const after = await this.stage.evaluate(readNumbers);
    const panned = Math.max(0, ...before.map((was) => {
      const is = after.find((n) => n.value === was.value);
      return is ? distance(was, is) : Infinity;
    }));
    return { selected: await this.selected(), text: await this.selectedText(), panned };
  }

  /** Double-clicks the middle of a drawn number, then reads what is selected. */
  async doubleClick(number: DrawnNumber): Promise<{ selected: string[]; text: string }> {
    await this.page.mouse.dblclick(number.x, number.y);
    return { selected: await this.selected(), text: await this.selectedText() };
  }

  /** A point on the stage's background at the height of `number`, `side` of every drawn number on that row. */
  async backgroundBeside(number: DrawnNumber, side: 'left' | 'right', context: string): Promise<Point> {
    const box = await this.box();
    const row = (await this.numbers(context)).filter((n) => n.bottom > number.top && n.top < number.bottom);
    const x = side === 'left' ? Math.min(...row.map((n) => n.left)) - 12 : Math.max(...row.map((n) => n.right)) + 12;
    const inside = x > box.x + 4 && x < box.x + box.width - 4;
    expect(inside, `${context}: the stage (x ${Math.round(box.x)} to ${Math.round(box.x + box.width)}) needs background ${side} of the numbers on the row of ${number.value}; x ${Math.round(x)}`).toBe(true);
    return { x, y: number.y };
  }

  /** A point just outside the stage, left of it, at the height of `number`. */
  async besideStage(number: DrawnNumber, context: string): Promise<Point> {
    const box = await this.box();
    const x = box.x - 24;
    expect(x, `${context}: the page needs room left of the stage (it starts at x ${Math.round(box.x)})`).toBeGreaterThan(0);
    return { x, y: number.y };
  }

  /** Triple-clicks the page's first heading (outside the drawing) and returns its text and the text then selected. */
  async selectHeading(context: string): Promise<{ heading: string; selected: string }> {
    const heading = this.page.getByRole('heading').first();
    await expect(heading, `${context}: the page should have a heading`).toBeVisible();
    await heading.click({ clickCount: 3 });
    return { heading: ((await heading.textContent()) ?? '').trim(), selected: await this.selectedText() };
  }
}
