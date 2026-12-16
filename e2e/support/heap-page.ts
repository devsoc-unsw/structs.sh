import { expect, type Locator, type Page } from '@playwright/test';
import { HeaderVariantPicker, type HeaderPickerLayout, type HeaderTabOrder } from './header-picker';
import { topicLabels } from './topics';
import { TransportControls } from './transport-controls';

export type HeapOrder = 'max' | 'min';

/** What the code panel's narration shows: the title naming the operation, and any text under it. */
export interface Narration {
  title: string;
  body: string;
}

/** The heap as drawn: the tree, the array of bars under it, and which keys are lit in each. */
export interface HeapDrawing {
  /** The tree's keys read level by level from the root, left to right: the array order of a complete tree. */
  tree: number[];
  /** Where the tree isn't drawn as a complete binary tree with each node under its own parent, one sentence each. */
  treeProblems: string[];
  /** How many edges between tree nodes are visible. */
  edges: number;
  /** The keys written on the bars under the tree, left to right. */
  array: number[];
  /** The index numbers written under the bars, left to right. */
  indexLabels: string[];
  /** Each key lit (highlighted) in the tree, with its circle's fill colour. */
  treeLit: Record<string, string>;
  /** Each key lit (highlighted) in the array, with its bar's fill colour. */
  arrayLit: Record<string, string>;
}

/** What the heap page shows at one moment. */
export interface HeapPageState extends HeapDrawing {
  /** The C line marked current in the code panel, trimmed, or null when none is. */
  codeLine: string | null;
  /** The current line's number (1-based) in the code panel's listing, or null when none is current. */
  codeLineNumber: number | null;
  /** How many lines the code panel lists. */
  codeLineCount: number;
  narration: Narration;
}

/** The names the header's variant picker uses for each order. */
export const ORDER_NAMES: Record<HeapOrder, string> = { max: 'Max-heap', min: 'Min-heap' };

/** The accessible name of the header's variant picker on /visualiser/heaps. */
const ORDER_PICKER_NAME = 'Heap order';
const ORDERS: readonly HeapOrder[] = ['max', 'min'];

const heapLabels = topicLabels.heaps ?? {};

/**
 * Drives /visualiser/heaps (docs/heap.md) and reads what it shows. Only this file knows the heap's markup; the
 * header's "Heap order" picker is read through `HeaderVariantPicker` (header-picker.ts).
 */
export class HeapPage {
  readonly transport: TransportControls;
  private readonly picker: HeaderVariantPicker;

  constructor(readonly page: Page) {
    this.transport = new TransportControls(page);
    this.picker = new HeaderVariantPicker(page, ORDER_PICKER_NAME, ORDERS.map((order) => ORDER_NAMES[order]));
  }

  // ---------------------------------------------------------------- drawing

  /**
   * Reads the drawing (`heapScene.ts`) from #visualiser-canvas:
   * - The tree: every visible number outside `[data-heap-bars]`, each in a circle. Its keys are read level by
   *   level (by height on screen), left to right, which is the array order of a complete binary tree.
   *   A node is lit when its circle's fill and stroke are the same colour (BST's `highlightNode`).
   * - The edges: visible `<line>`s inside `[data-heap-edges]`.
   * - The array: inside `[data-heap-bars]`, the upper row of numbers is the keys on sorting's bars, and the
   *   lower row is the index under each bar. A bar is lit when its fill isn't the ink colour the index
   *   numbers are written in (sorting's `highlightItem`).
   */
  async drawing(): Promise<HeapDrawing> {
    const canvas = this.page.locator('#visualiser-canvas');
    const empty: HeapDrawing = { tree: [], treeProblems: [], edges: 0, array: [], indexLabels: [], treeLit: {}, arrayLit: {} };
    if ((await canvas.count()) === 0) return empty;
    return canvas.evaluate((svg): HeapDrawing => {
      const shown = (el: Element) => {
        for (let node: Element | null = el; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (Number(style.opacity) < 0.5 || style.visibility === 'hidden' || style.display === 'none') return false;
          if (node === svg) break;
        }
        const box = el.getBoundingClientRect();
        return box.width > 0 || box.height > 0;
      };
      const centre = (el: Element) => {
        const box = el.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const nearest = <T extends Element>(items: T[], at: { x: number; y: number }, horizontalOnly = false) =>
        items.reduce<{ item: T | null; d: number }>(
          (best, item) => {
            const c = centre(item);
            const d = horizontalOnly ? Math.abs(c.x - at.x) : Math.hypot(c.x - at.x, c.y - at.y);
            return d < best.d ? { item, d } : best;
          },
          { item: null, d: Infinity },
        ).item;
      const rows = <T extends { y: number }>(items: T[], tolerance: number): T[][] => {
        const sorted = [...items].sort((a, b) => a.y - b.y);
        const grouped: T[][] = [];
        for (const item of sorted) {
          const row = grouped[grouped.length - 1];
          if (row && Math.abs(row[0].y - item.y) <= tolerance) row.push(item);
          else grouped.push([item]);
        }
        return grouped;
      };

      const barsGroup = svg.querySelector('[data-heap-bars]');
      const edgesGroup = svg.querySelector('[data-heap-edges]');
      const numbers = Array.from(svg.querySelectorAll('text')).filter(
        (text) => /^\d+$/.test((text.textContent ?? '').trim()) && shown(text),
      );
      const circles = Array.from(svg.querySelectorAll('circle')).filter(shown);

      // The tree.
      const nodes = numbers
        .filter((text) => !barsGroup?.contains(text))
        .map((text) => {
          const at = centre(text);
          const circle = nearest(circles, at);
          const style = circle ? getComputedStyle(circle) : null;
          return { key: Number((text.textContent ?? '').trim()), ...at, fill: style?.fill ?? '', stroke: style?.stroke ?? '' };
        });
      const levels = rows(nodes, 5).map((level) => level.sort((a, b) => a.x - b.x));
      const ordered = levels.flat();
      const treeProblems: string[] = [];
      levels.forEach((level, depth) => {
        const room = 2 ** depth;
        if (level.length > room) treeProblems.push(`level ${depth} holds ${level.length} nodes (${level.map((n) => n.key).join(', ')}), more than ${room}`);
        if (depth < levels.length - 1 && level.length < room)
          treeProblems.push(`level ${depth} holds ${level.length} nodes (${level.map((n) => n.key).join(', ')}) but isn't the last level, so it should be full (${room})`);
      });
      ordered.forEach((node, i) => {
        if (i === 0) return;
        const depth = Math.floor(Math.log2(i + 1));
        const parentIndex = Math.floor((i - 1) / 2);
        const parent = ordered[parentIndex];
        const above = levels[depth - 1] ?? [];
        const closest = above.reduce((best, n) => (Math.abs(n.x - node.x) < Math.abs(best.x - node.x) ? n : best), above[0]);
        if (closest && closest !== parent)
          treeProblems.push(`${node.key} (index ${i}) sits under ${closest.key}, not under its parent ${parent?.key} (index ${parentIndex})`);
        const left = i % 2 === 1;
        if (parent && (left ? node.x >= parent.x : node.x <= parent.x))
          treeProblems.push(`${node.key} (index ${i}) should be the ${left ? 'left' : 'right'} child of ${parent.key} (index ${parentIndex}), drawn ${left ? 'left' : 'right'} of it`);
      });

      // The array: the upper row of numbers is the keys, the lower row the indices.
      const barNumbers = numbers
        .filter((text) => barsGroup?.contains(text))
        .map((text) => ({ text, ...centre(text) }));
      const [valueRow = [], labelRow = []] = rows(barNumbers, 4).map((row) => row.sort((a, b) => a.x - b.x));
      const ink = labelRow[0] ? getComputedStyle(labelRow[0].text).fill : '';
      const rects = barsGroup ? Array.from(barsGroup.querySelectorAll('rect')).filter(shown) : [];
      const array = valueRow.map((value) => {
        const rect = nearest(rects, value, true);
        return { key: Number((value.text.textContent ?? '').trim()), fill: rect ? getComputedStyle(rect).fill : '' };
      });

      const lines = edgesGroup ? Array.from(edgesGroup.querySelectorAll('line')).filter(shown) : [];
      return {
        tree: ordered.map((n) => n.key),
        treeProblems,
        edges: lines.length,
        array: array.map((bar) => bar.key),
        indexLabels: labelRow.map((label) => (label.text.textContent ?? '').trim()),
        treeLit: Object.fromEntries(ordered.filter((n) => n.fill !== '' && n.fill === n.stroke).map((n) => [String(n.key), n.fill])),
        arrayLit: Object.fromEntries(array.filter((bar) => ink !== '' && bar.fill !== '' && bar.fill !== ink).map((bar) => [String(bar.key), bar.fill])),
      };
    });
  }

  // ------------------------------------------------------------- code panel

  /** The code panel's narration: its title, and the text under it ('' for none). Both '' when idle. */
  async narration(): Promise<Narration> {
    const paragraphs = this.page.locator('aside[aria-labelledby="code-title"] [aria-live] p');
    const texts = (await paragraphs.allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim());
    return { title: texts[0] ?? '', body: texts.slice(1).join(' ').trim() };
  }

  private get codeList(): Locator {
    return this.page.getByRole('list', { name: 'Code for this operation' });
  }

  /** The current C line (aria-current="step"), its number in the listing, and how many lines are listed. */
  async code(): Promise<{ line: string | null; number: number | null; count: number }> {
    if ((await this.codeList.count()) === 0) return { line: null, number: null, count: 0 };
    return this.codeList.first().evaluate((list) => {
      const items = Array.from(list.querySelectorAll('li'));
      const at = items.findIndex((item) => item.getAttribute('aria-current') === 'step');
      const text = at === -1 ? null : (items[at].querySelector('code')?.textContent ?? items[at].textContent ?? '');
      return { line: text === null ? null : text.replace(/\s+/g, ' ').trim(), number: at === -1 ? null : at + 1, count: items.length };
    });
  }

  async state(): Promise<HeapPageState> {
    const drawing = await this.drawing();
    const code = await this.code();
    return { ...drawing, codeLine: code.line, codeLineNumber: code.number, codeLineCount: code.count, narration: await this.narration() };
  }

  /** Waits for the heap's drawing to be on the page and for it, the code panel and playback to stop changing. */
  async settled(context: string): Promise<HeapPageState> {
    await expect(
      this.page.locator('#visualiser-canvas [data-heap-bars]'),
      `${context}: the heap drawing (its [data-heap-bars] group in #visualiser-canvas, drawn by heapScene's drawHeap) should be on the page (page at ${this.page.url()})`,
    ).toBeAttached();
    let previous = '';
    let state: HeapPageState | undefined;
    await expect
      .poll(
        async () => {
          state = await this.state();
          const now = JSON.stringify({ state, progress: await this.transport.progress(context) });
          const still = now === previous;
          previous = now;
          return still;
        },
        { intervals: [250], message: `${context}: the heap drawing, code panel and Animation progress should stop changing` },
      )
      .toBe(true);
    return state!;
  }

  // ---------------------------------------------------------------- stepping

  /** Presses Next step, waits for that step to finish, and returns what the page shows. */
  async nextStep(context: string): Promise<HeapPageState> {
    await this.pressAndWaitForMove(() => this.transport.stepForward(), 'Next step', context);
    return this.settled(`${context}, after Next step`);
  }

  /** Presses Next step `count` times, waiting for each step to finish, and returns what the last step shows. */
  async advanceSteps(count: number, context: string): Promise<HeapPageState> {
    if (!Number.isInteger(count) || count < 1) {
      throw new Error(`${context}: advanceSteps requires a positive integer count, got ${count}`);
    }
    let state = await this.nextStep(context);
    for (let i = 1; i < count; i += 1) {
      state = await this.nextStep(`${context}, Next step${i === 1 ? '' : ` x${i}`}`);
    }
    return state;
  }

  /** Presses Previous step, waits for the drawing to settle, and returns what the page shows. */
  async previousStep(context: string): Promise<HeapPageState> {
    await this.pressAndWaitForMove(() => this.transport.stepBack(), 'Previous step', context);
    return this.settled(`${context}, after Previous step`);
  }

  /** Presses Play, waits for progress to reach 100%, and returns what the settled page shows. */
  async playToEnd(context: string, timeout = 30_000): Promise<HeapPageState> {
    await this.transport.play();
    await expect
      .poll(() => this.transport.roundedProgress(context), {
        timeout,
        message: `${context}: Animation progress should reach 100`,
      })
      .toBe(100);
    return this.settled(`${context}, played to the end`);
  }

  private async pressAndWaitForMove(press: () => Promise<void>, name: string, context: string): Promise<void> {
    const before = await this.transport.progress(context);
    await press();
    await expect
      .poll(() => this.transport.progress(context), { message: `${context}: ${name} from progress ${before} should move Animation progress` })
      .not.toBe(before);
  }

  /**
   * From a run already started, goes Back to the start and presses Next step until the end, waiting for each
   * step to finish, and returns what the page showed after each step.
   */
  async stepThrough(context: string): Promise<HeapPageState[]> {
    await this.transport.rewind();
    const steps: HeapPageState[] = [];
    while ((await this.transport.roundedProgress(context)) < 100) {
      if (steps.length > 120) throw new Error(`${context}: more than 120 Next step presses without reaching the end`);
      steps.push(await this.nextStep(`${context}, Next step ${steps.length + 1} from Back to the start`));
    }
    return steps;
  }

  // -------------------------------------------------------------- operations

  /** Chooses `command` (insert or pop) in Operations and checks its Run button is enabled, without pressing it. */
  async expectRunEnabled(command: 'insert' | 'pop', context: string): Promise<void> {
    const label = heapLabels[command] ?? command;
    const operations = this.page.getByRole('region', { name: 'Operations' });
    await operations.getByRole('radio', { name: label, exact: true }).click();
    await expect(
      operations.getByRole('button', { name: `Run ${label.toLowerCase()}` }),
      `${context}: after choosing ${label} in Operations, its "Run ${label.toLowerCase()}" button should be enabled (a full or empty heap disables nothing)`,
    ).toBeEnabled();
  }

  // ---------------------------------------------------------- variant picker

  /** The names of the variant picker's options, in page order. */
  async orderOptions(context: string): Promise<string[]> {
    return this.picker.options(context);
  }

  /** The order whose radio is checked in the variant picker, or null when none is. */
  async pickedOrder(context: string): Promise<HeapOrder | null> {
    const picked = await this.picker.pickedOption(context);
    return ORDERS.find((order) => ORDER_NAMES[order] === picked) ?? null;
  }

  /** Chooses `order` in the header's variant picker, which starts the rebuild. */
  async chooseOrder(order: HeapOrder, context: string): Promise<void> {
    await this.picker.chooseOption(ORDER_NAMES[order], context);
  }

  /** How the page header fits the viewport with the "Heap order" picker showing (see `HeaderVariantPicker.layout`). */
  async headerLayout(context: string): Promise<HeaderPickerLayout> {
    return this.picker.layout(context);
  }

  // ---------------------------------------------------------- header keyboard

  /** The label of the focused header control, or null when focus is outside the header (dropped to <body>, say). */
  async focusedHeaderControl(): Promise<string | null> {
    return this.picker.focusedControl();
  }

  /** Where Tab presses from the "structs.sh home" link go in the page header (see `HeaderVariantPicker.tabOrder`). */
  async headerTabOrder(context: string): Promise<HeaderTabOrder> {
    return this.picker.tabOrder(context);
  }

  /** Focuses the "structs.sh home" link and presses Tab until the checked radio in the "Heap order" picker has focus. */
  async tabToCheckedOrder(context: string): Promise<void> {
    await this.picker.tabToCheckedOption(context);
  }

  /** After a resize, waits for the "Heap order" picker to sit on the brand link's row (`inline`) or below it (`below`). */
  async waitForPickerRow(position: 'inline' | 'below', context: string): Promise<void> {
    await this.picker.waitForRow(position, context);
  }

  /** Each radio group or combobox in the page header, as `role "name"`: the variant pickers it shows. */
  async headerPickers(): Promise<string[]> {
    return this.picker.pickers();
  }
}
