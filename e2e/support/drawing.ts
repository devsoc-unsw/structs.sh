import { expect, type Locator } from '@playwright/test';

/** A pointer-name label and the value of the node it is drawn beside, or null if it is beside none. */
export type PointerLabel = { name: string; node: string | null };

/** One step's drawing: the highlighted line, every label, and the labels that are node values. */
export type DrawnStep = { line: number | null; labels: string[]; nodes: string[] };

/**
 * The values of the nodes drawn, the pairs drawn on each other, the values
 * wider than their circle, and the full values shown on hovering a small one.
 */
export type DrawnCircles = { nodes: string[]; touching: string[]; cutOff: string[]; onHover: string[] };

/** `title` is null for a node whose value is written in full at the usual size. */
type Circle = { opacity: number; text: string; title: string | null; textWidth: number; x: number; y: number; width: number };

type LabelWithOpacity = { text: string; opacity: number };
type LabelWithPlace = LabelWithOpacity & { x: number; y: number };

/** How far apart, in pixels, two label centres can be and still count as one column. */
const SAME_COLUMN_PX = 4;

/**
 * The labels that are node values: a number, or "??" for a node whose value
 * could not be read. The others are pointer names ("list", "head, n").
 */
export const nodeValues = (labels: string[]): string[] =>
  labels.filter((label) => /^(-?\d+|\?\?)$/.test(label));

/**
 * Reads what the visual debugger's visualiser has drawn. DebuggerPage uses it;
 * tests go through DebuggerPage.
 */
export class Drawing {
  constructor(private readonly visualiser: Locator) {}

  /** Labels drawn in the visualiser: node values and pointer names. */
  async labels(): Promise<string[]> {
    return this.visualiser.locator('svg text').allTextContents();
  }

  /**
   * The labels a user can see once the drawing has stopped changing. The
   * visualiser redraws a moment after a step and fades nodes in and out, and
   * a node it hides stays in the page at opacity 0, so this counts a label
   * only when it is at least half opaque. Settled means the same labels, at
   * the same opacity, in reads `stableMs` apart.
   */
  async settledVisibleLabels(stableMs = 500, timeoutMs = 10_000): Promise<string[]> {
    const settled = await this.settled(() => this.labelsWithOpacity(), stableMs, timeoutMs, 'changing', ' and opacities');
    return settled.filter(({ opacity }) => opacity >= 0.5).map(({ text }) => text);
  }

  /**
   * The pointer names drawn once the drawing has stopped moving, each with
   * the node it points at, sorted by name. The visualiser draws a pointer as
   * an arrow below its node with the name under it, so a name belongs to the
   * nearest node above it in its column. Labels whose centres are within
   * SAME_COLUMN_PX share a column: one digit's box can sit a pixel off
   * another's. Names stacked for one node ("head," over "n") each count,
   * without the comma.
   */
  async settledPointerLabels(stableMs = 500, timeoutMs = 10_000): Promise<PointerLabel[]> {
    const settled = await this.settled(() => this.labelsWithPlace(), stableMs, timeoutMs, 'moving', '');
    const visible = settled.filter(({ opacity }) => opacity >= 0.5);
    const isNode = (text: string) => nodeValues([text]).length === 1;
    const nodes = visible.filter(({ text }) => isNode(text));
    return visible
      .filter(({ text }) => !isNode(text) && text.trim() !== '')
      .map((label) => {
        const above = nodes.filter((node) => node.y < label.y);
        const nearestX = Math.min(...above.map((node) => Math.abs(node.x - label.x)));
        const owner = above
          .filter((node) => Math.abs(node.x - label.x) <= nearestX + SAME_COLUMN_PX)
          .sort((a, b) => b.y - a.y)[0];
        return { name: label.text.replace(/,$/, ''), node: owner?.text ?? null };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * The fully visible nodes once the drawing has stopped moving, sorted by
   * value, the pairs whose circles touch, as "3 and 8", and the values wider
   * than their circle, whose ends can't be seen. Check `nodes` too: a node left
   * faded is in none of them.
   */
  async settledCircles(stableMs = 500, timeoutMs = 10_000): Promise<DrawnCircles> {
    const settled = await this.settled(() => this.circles(), stableMs, timeoutMs, 'moving or fading', '');
    const circles = settled.filter(({ opacity }) => opacity === 1);
    const touching = circles.flatMap((a, i) =>
      circles
        .slice(i + 1)
        .filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.width + b.width) / 2)
        .map((b) => [a.text, b.text].sort().join(' and ')),
    );
    const cutOff = circles.filter(({ width, textWidth }) => textWidth > width).map(({ text }) => text);
    return { nodes: circles.map(({ text }) => text).sort(), touching, cutOff, onHover: circles.flatMap(({ title }) => title ?? []).sort() };
  }

  /** How many fully visible arrows go back over a list, as a circular list's last one does, once the drawing has stopped changing. */
  async settledArrowsBack(stableMs = 500, timeoutMs = 10_000): Promise<number> {
    const read = () =>
      this.visualiser
        .locator('svg g:has(> path[marker-end])')
        .evaluateAll((arrows) => arrows.map((arrow) => Number(getComputedStyle(arrow).opacity)));
    return (await this.settled(read, stableMs, timeoutMs, 'fading', '')).filter((opacity) => opacity === 1).length;
  }

  /**
   * Reads `read` every `stableMs` until two reads in a row match, and returns
   * that read. Both start unread, so settling takes two real reads.
   */
  private async settled<T>(
    read: () => Promise<T>,
    stableMs: number,
    timeoutMs: number,
    kept: string,
    what: string,
  ): Promise<T> {
    let previous: string | undefined;
    let current: string | undefined;
    try {
      await expect
        .poll(
          async () => {
            previous = current;
            current = JSON.stringify(await read());
            return previous !== undefined && current === previous;
          },
          { intervals: [stableMs], timeout: timeoutMs },
        )
        .toBe(true);
    } catch {
      throw new Error(`the visualiser's drawing kept ${kept} for ${timeoutMs}ms; last labels${what}: ${current}`);
    }
    return JSON.parse(current ?? '[]') as T;
  }

  /**
   * Each label in the visualiser with how opaque it is, counting its
   * ancestors' opacity, rounded to 0.01. Hidden or undisplayed counts as 0.
   */
  private async labelsWithOpacity(): Promise<LabelWithOpacity[]> {
    return this.visualiser.locator('svg text').evaluateAll((labels) =>
      labels.map((label) => {
        let opacity = 1;
        for (let el: Element | null = label; el; el = el.parentElement) {
          const style = getComputedStyle(el);
          opacity *= style.display === 'none' || style.visibility === 'hidden' ? 0 : Number(style.opacity);
        }
        return { text: label.textContent ?? '', opacity: Math.round(opacity * 100) / 100 };
      }),
    );
  }

  /** Each label with its opacity (as in labelsWithOpacity) and the centre of its box on screen, rounded to 1px. */
  private async labelsWithPlace(): Promise<LabelWithPlace[]> {
    return this.visualiser.locator('svg text').evaluateAll((labels) =>
      labels.map((label) => {
        let opacity = 1;
        for (let el: Element | null = label; el; el = el.parentElement) {
          const style = getComputedStyle(el);
          opacity *= style.display === 'none' || style.visibility === 'hidden' ? 0 : Number(style.opacity);
        }
        const box = label.getBoundingClientRect();
        return {
          text: label.textContent ?? '',
          opacity: Math.round(opacity * 100) / 100,
          x: Math.round(box.x + box.width / 2),
          y: Math.round(box.y + box.height / 2),
        };
      }),
    );
  }

  /** Each node: its opacity, its value and how wide that is, and its circle's centre and width, on screen, rounded to 0.1px. */
  private async circles(): Promise<Circle[]> {
    return this.visualiser.locator('svg g:has(> circle)').evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.querySelector('circle')!.getBoundingClientRect();
        return {
          opacity: Number(getComputedStyle(node).opacity),
          text: node.querySelector('text')?.textContent ?? '',
          title: node.querySelector('title')?.textContent ?? null,
          textWidth: Math.round((node.querySelector('text')?.getBoundingClientRect().width ?? 0) * 10) / 10,
          x: Math.round((box.x + box.width / 2) * 10) / 10,
          y: Math.round((box.y + box.height / 2) * 10) / 10,
          width: Math.round(box.width * 10) / 10,
        };
      }),
    );
  }
}
