import { expect, type Page, type Route } from '@playwright/test';
import { TransportControls } from './transport-controls';

export type SlotKind = 'empty' | 'occupied' | 'tombstone';

/** A rectangle in the drawing's own coordinates (the canvas SVG's user space, before the camera). */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** One drawn bucket, read from `[data-hash-slot="i"]`. */
export interface DrawnSlot {
  /** The bucket's position, from its `data-hash-slot` attribute. */
  index: number;
  /** The bucket number drawn under it (`[data-hash-index]`). */
  label: string;
  kind: SlotKind;
  /** The visible key text: a key, `DEL`, or '' for an empty bucket. */
  value: string;
  /** The bucket rect's border: dashed for a DEL bucket, solid otherwise. */
  border: 'solid' | 'dashed';
  /** The bucket rect's computed fill and stroke colours. */
  fill: string;
  stroke: string;
  /** Whether the bucket is lit: painted in one highlight colour, fill and border alike. */
  lit: boolean;
  /** The bucket rect, in drawing coordinates. */
  box: Box | null;
  /** The centre of the bucket number text, in drawing coordinates. */
  labelCentre: Point | null;
  /** The centre of the key text, in drawing coordinates, or null when the bucket shows none. */
  valueCentre: Point | null;
}

/** The probe pointer under the buckets. */
export interface DrawnPointer {
  /** How many pointers are drawn (there should be one at most). */
  count: number;
  shown: boolean;
  box: Box | null;
  /** The bucket whose centre the shown pointer sits under, or null. */
  under: number | null;
}

/** What the code panel's narration shows: the title naming the operation, and any text under it. */
export interface Narration {
  title: string;
  body: string;
}

/** What the hash table shows at one moment. */
export interface HashTableState {
  slots: DrawnSlot[];
  wrapShown: boolean;
  /** The lit buckets, in bucket order. */
  lit: number[];
  /** Each lit bucket's colour. */
  litColours: Record<number, string>;
  pointer: DrawnPointer;
  /** The C line marked current in the code panel, trimmed, or null when none is. */
  codeLine: string | null;
  narration: Narration;
}

/** Sorting's row as drawn: each bar's rect and each value's text centre, left to right. */
export interface SortingRow {
  bars: Box[];
  values: Point[];
}

/** The buckets as "0:_ 1:12 2:DEL ...", for failure messages and whole-table comparisons. */
export const describeSlots = (slots: DrawnSlot[]): string =>
  slots.map((slot) => `${slot.index}:${slot.value || '_'}`).join(' ');

/** The stored keys in bucket order. */
export const keysOf = (slots: DrawnSlot[]): number[] =>
  slots.filter((slot) => slot.kind === 'occupied').map((slot) => Number(slot.value));

const CHALLENGES_WASM = /challenges[^/]*\.wasm(\?.*)?$/;

/** The v1 parts that must be gone: separate highlight and target rects, banners and the step status line. */
const RETIRED_PARTS = ['[data-hash-highlight]', '[data-hash-target]', '[data-hash-banner]', '[data-hash-phone-banner]', '[data-step-status]'];

type Drawing = { slots: DrawnSlot[]; pointer: DrawnPointer; wrapShown: boolean };

/**
 * Reads the hash table visualiser's drawing (the `data-hash-*` markup promised in
 * docs/hash-table.md, step R), its code panel's narration and current line, and the wasm loading
 * and error views. Like `VisualiserPage`, only this file knows that markup.
 */
export class HashTablePage {
  readonly transport: TransportControls;

  constructor(readonly page: Page) {
    this.transport = new TransportControls(page);
  }

  // ---------------------------------------------------------------- drawing

  /** The buckets, pointer and wrap arc, read at one moment. */
  async drawing(): Promise<Drawing> {
    const canvas = this.page.locator('#visualiser-canvas');
    if ((await canvas.count()) === 0) return { slots: [], pointer: { count: 0, shown: false, box: null, under: null }, wrapShown: false };
    return canvas.evaluate((svg): Drawing => {
      const round = (n: number) => Math.round(n * 100) / 100;
      const opacity = (el: Element | null) => {
        let total = 1;
        for (let node: Element | null = el; node && node !== svg.parentElement; node = node.parentElement) {
          total *= Number(getComputedStyle(node).opacity);
          if (node === svg) break;
        }
        return el ? total : 0;
      };
      /** The element's box in the canvas SVG's user space: its getBBox() through its and its ancestors' transforms. */
      const boxOf = (el: Element | null) => {
        if (!el) return null;
        const graphic = el as SVGGraphicsElement;
        const b = graphic.getBBox();
        let m = new DOMMatrix();
        for (let node: Element | null = el; node && node !== svg; node = node.parentElement) {
          const list = (node as SVGGraphicsElement).transform?.baseVal;
          if (!list) continue;
          let own = new DOMMatrix();
          for (let i = 0; i < list.numberOfItems; i += 1) {
            const t = list.getItem(i).matrix;
            own = own.multiply(new DOMMatrix([t.a, t.b, t.c, t.d, t.e, t.f]));
          }
          m = own.multiply(m);
        }
        const p1 = new DOMPoint(b.x, b.y).matrixTransform(m);
        const p2 = new DOMPoint(b.x + b.width, b.y + b.height).matrixTransform(m);
        return {
          x: round(Math.min(p1.x, p2.x)),
          y: round(Math.min(p1.y, p2.y)),
          width: round(Math.abs(p2.x - p1.x)),
          height: round(Math.abs(p2.y - p1.y)),
        };
      };
      const centreOf = (el: Element | null) => {
        const box = boxOf(el);
        return box ? { x: round(box.x + box.width / 2), y: round(box.y + box.height / 2) } : null;
      };
      const slots = Array.from(svg.querySelectorAll('[data-hash-slot]'))
        .map((group) => {
          const rect = group.querySelector('[data-hash-box]');
          const style = rect ? getComputedStyle(rect) : null;
          const fill = style?.fill ?? '';
          const stroke = style?.stroke ?? '';
          const dash = (style?.strokeDasharray ?? '').trim();
          // The key text that is visible (there should be one; take the last if more are).
          const shownValues = Array.from(group.querySelectorAll('[data-hash-value]')).filter(
            (text) => (text.textContent ?? '').trim() !== '' && opacity(text) >= 0.5,
          );
          const valueEl = shownValues.length > 0 ? shownValues[shownValues.length - 1] : null;
          const value = (valueEl?.textContent ?? '').trim();
          const kind = value === 'DEL' ? 'tombstone' : /^\d+$/.test(value) ? 'occupied' : 'empty';
          const label = group.querySelector('[data-hash-index]');
          return {
            index: Number(group.getAttribute('data-hash-slot')),
            label: (label?.textContent ?? '').trim(),
            kind: kind as 'empty' | 'occupied' | 'tombstone',
            value,
            border: (dash !== '' && dash !== 'none' ? 'dashed' : 'solid') as 'solid' | 'dashed',
            fill,
            stroke,
            lit: !!rect && fill !== '' && fill === stroke,
            box: boxOf(rect),
            labelCentre: centreOf(label),
            valueCentre: centreOf(valueEl),
          };
        })
        .sort((a, b) => a.index - b.index);
      const pointers = Array.from(svg.querySelectorAll('[data-hash-pointer]'));
      const pointerEl = pointers.length === 1 ? pointers[0] : null;
      const shown = !!pointerEl && opacity(pointerEl) >= 0.5;
      const pointerBox = boxOf(pointerEl);
      const pointerCentre = pointerBox ? pointerBox.x + pointerBox.width / 2 : NaN;
      const under = shown
        ? (slots.find((slot) => slot.box && Math.abs(slot.box.x + slot.box.width / 2 - pointerCentre) <= 1.5)?.index ?? null)
        : null;
      const wrap = svg.querySelector('[data-hash-wrap]');
      return {
        slots,
        pointer: { count: pointers.length, shown, box: pointerBox, under },
        wrapShown: !!wrap && opacity(wrap) >= 0.5,
      };
    });
  }

  async slots(): Promise<DrawnSlot[]> {
    return (await this.drawing()).slots;
  }

  /** Whether the 10 → 0 wrap-around arc is visible. */
  async wrapShown(): Promise<boolean> {
    return (await this.drawing()).wrapShown;
  }

  /** The v1 selectors still in the page: separate highlight/target rects, banners, the step status line. Should be []. */
  async retiredParts(): Promise<string[]> {
    const found: string[] = [];
    for (const selector of RETIRED_PARTS) {
      if ((await this.page.locator(selector).count()) > 0) found.push(selector);
    }
    return found;
  }

  /** The code panel's narration: its title, and the text under it ('' for none). Both '' when idle. */
  async narration(): Promise<Narration> {
    const paragraphs = this.page.locator('aside[aria-labelledby="code-title"] [aria-live] p');
    const texts = (await paragraphs.allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim());
    return { title: texts[0] ?? '', body: texts.slice(1).join(' ').trim() };
  }

  /**
   * Reads the sorting visualiser's row, once `count` bars are drawn (open /visualiser/sorting-algorithms
   * first): each bar's rect and each value text's centre, left to right, in drawing coordinates.
   */
  async sortingRow(count: number): Promise<SortingRow> {
    const read = () =>
      this.page.locator('#visualiser-canvas').evaluate((svg): SortingRow => {
        const round = (n: number) => Math.round(n * 100) / 100;
        const visible = (el: Element) => {
          for (let node: Element | null = el; node && node !== svg; node = node.parentElement) {
            if (Number(getComputedStyle(node).opacity) < 0.5) return false;
          }
          return true;
        };
        const boxOf = (el: Element) => {
          const b = (el as SVGGraphicsElement).getBBox();
          return { x: round(b.x), y: round(b.y), width: round(b.width), height: round(b.height) };
        };
        const bars = Array.from(svg.querySelectorAll('rect'))
          .filter(visible)
          .map(boxOf)
          .filter((box) => box.width === 50)
          .sort((a, b) => a.x - b.x);
        const values = Array.from(svg.querySelectorAll('text'))
          .filter((text) => visible(text) && /^\d+$/.test((text.textContent ?? '').trim()))
          .map(boxOf)
          .map((box) => ({ x: round(box.x + box.width / 2), y: round(box.y + box.height / 2) }))
          .sort((a, b) => a.x - b.x);
        return { bars, values };
      });
    await expect
      .poll(async () => {
        const row = await read();
        return [row.bars.length, row.values.length];
      }, { message: `/visualiser/sorting-algorithms: ${count} visible bars (50 wide) and value texts should be drawn` })
      .toEqual([count, count]);
    return read();
  }

  /** The C line marked as current (aria-current="step") in the code panel, or null when no line is. */
  async codeLine(): Promise<string | null> {
    const current = this.page
      .getByRole('list', { name: 'Code for this operation' })
      .locator('li[aria-current="step"] code')
      .filter({ visible: true });
    if ((await current.count()) === 0) return null;
    return ((await current.first().textContent()) ?? '').replace(/\s+/g, ' ').trim();
  }

  /** Whether the highlighted C line is completely inside the visible scroll window of the code list. */
  async codeLineInView(): Promise<boolean> {
    const list = this.page.getByRole('list', { name: 'Code for this operation' });
    const current = list.locator('li[aria-current="step"]');
    if ((await current.count()) === 0) return false;
    return current.first().evaluate((item) => {
      const scroller = item.closest('ol');
      if (!scroller) return false;
      const itemRect = item.getBoundingClientRect();
      const boxRect = scroller.getBoundingClientRect();
      return itemRect.top >= boxRect.top - 1 && itemRect.bottom <= boxRect.bottom + 1;
    });
  }

  async state(): Promise<HashTableState> {
    const { slots, pointer, wrapShown } = await this.drawing();
    const lit = slots.filter((slot) => slot.lit);
    return {
      slots,
      wrapShown,
      lit: lit.map((slot) => slot.index),
      litColours: Object.fromEntries(lit.map((slot) => [slot.index, slot.fill])),
      pointer,
      codeLine: await this.codeLine(),
      narration: await this.narration(),
    };
  }

  /** Waits for 11 buckets to be drawn and for the drawing, code panel and playback to stop changing, then returns them. */
  async settled(context: string): Promise<HashTableState> {
    await expect
      .poll(async () => (await this.slots()).length, {
        message: `${context}: the hash table should draw 11 buckets ([data-hash-slot] groups in #visualiser-canvas)`,
      })
      .toBe(11);
    let previous = '';
    let state: HashTableState | undefined;
    await expect
      .poll(
        async () => {
          state = await this.state();
          const now = JSON.stringify({ state, progress: await this.transport.progress(context) });
          const still = now === previous;
          previous = now;
          return still;
        },
        { intervals: [200], message: `${context}: the hash table drawing, code panel and Animation progress should stop changing` },
      )
      .toBe(true);
    return state!;
  }

  /** Presses Next step, waits for that step to finish, and returns what the table shows. */
  async nextStep(context: string): Promise<HashTableState> {
    await this.pressAndSettle(() => this.transport.stepForward(), 'Next step', context);
    return this.settled(`${context}, after Next step`);
  }

  /** Presses Previous step, waits for the drawing to settle, and returns what the table shows. */
  async previousStep(context: string): Promise<HashTableState> {
    await this.pressAndSettle(() => this.transport.stepBack(), 'Previous step', context);
    return this.settled(`${context}, after Previous step`);
  }

  private async pressAndSettle(press: () => Promise<void>, name: string, context: string): Promise<void> {
    const before = await this.transport.progress(context);
    await press();
    await expect
      .poll(() => this.transport.progress(context), { message: `${context}: ${name} from progress ${before} should move Animation progress` })
      .not.toBe(before);
  }

  /**
   * From a run already played, goes Back to the start and presses Next step until the end, waiting
   * for each step to finish, and returns what the table showed after each step.
   */
  async stepThrough(context: string): Promise<HashTableState[]> {
    await this.transport.rewind();
    const steps: HashTableState[] = [];
    while ((await this.transport.roundedProgress(context)) < 100) {
      if (steps.length > 40) throw new Error(`${context}: more than 40 Next step presses without reaching the end`);
      steps.push(await this.nextStep(`${context}, Next step ${steps.length + 1} from Back to the start`));
    }
    return steps;
  }

  // ------------------------------------------------------------ wasm loading

  /**
   * Answers the next request for challenges.wasm with a 500, then lets later ones through.
   * Returns a reader of how many requests were failed, so a test can check the failure was served.
   */
  async failChallengesWasmOnce(): Promise<() => number> {
    let failed = 0;
    await this.page.route(
      CHALLENGES_WASM,
      async (route: Route) => {
        failed += 1;
        await route.fulfill({ status: 500, contentType: 'text/plain', body: 'challenges.wasm unavailable (e2e)' });
      },
      { times: 1 },
    );
    return () => failed;
  }

  /**
   * Holds the next request for challenges.wasm until the returned function is called, so a test
   * can see the page while the wasm build is still loading. Calling the returned function releases
   * the request and resolves once the browser has downloaded and instantiated the wasm module.
   */
  async holdChallengesWasm(): Promise<() => Promise<void>> {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await this.page.addInitScript(() => {
      const original = WebAssembly.instantiate.bind(WebAssembly);
      let instantiated = 0;
      const win = window as unknown as { __wasmInstantiated?: () => number };
      win.__wasmInstantiated = () => instantiated;
      WebAssembly.instantiate = ((...args: Parameters<typeof WebAssembly.instantiate>) =>
        (original(...args) as Promise<unknown>).then((result) => {
          instantiated += 1;
          return result;
        })) as typeof WebAssembly.instantiate;
    });
    const responsePromise = this.page.waitForResponse(CHALLENGES_WASM);
    await this.page.route(
      CHALLENGES_WASM,
      async (route: Route) => {
        await released;
        await route.continue();
      },
      { times: 1 },
    );
    return async () => {
      release();
      await responsePromise;
      await expect
        .poll(
          () =>
            this.page.evaluate(
              () => (window as unknown as { __wasmInstantiated?: () => number }).__wasmInstantiated?.() ?? 0,
            ),
          { message: 'challenges.wasm should finish WebAssembly.instantiate after the held request is released' },
        )
        .toBeGreaterThan(0);
    };
  }

  async expectLoading(context: string): Promise<void> {
    await expect(this.page.getByRole('status').first(), `${context}: a loading view with role="status" should be shown`).toBeVisible();
    await expect(
      this.page.locator('#visualiser-canvas [data-hash-slot]'),
      `${context}: no hash table buckets should be drawn yet`,
    ).toHaveCount(0);
  }

  async expectLoadError(context: string): Promise<void> {
    await expect(this.page.getByRole('alert'), `${context}: an error view with role="alert" should be shown`).toBeVisible();
    await expect(this.retryButton(), `${context}: the error view should offer a Retry button`).toBeVisible();
  }

  async retry(): Promise<void> {
    await this.retryButton().click();
  }

  async expectNoLoadError(context: string): Promise<void> {
    await expect(this.page.getByRole('alert'), `${context}: the role="alert" error view should be gone`).toHaveCount(0);
  }

  private retryButton() {
    return this.page.getByRole('button', { name: /retry/i });
  }
}
