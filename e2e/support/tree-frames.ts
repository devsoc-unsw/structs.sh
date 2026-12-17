import type { Page } from '@playwright/test';
import { READ_TREE_FRAME_SOURCE, type TreeFrame } from './tree-view';

/**
 * Watching one step of a tree run while it plays, frame by frame, for the motions a settled step can't show: a
 * number fading to another, an edge moving to another node before the nodes move. `TreeFrames.watchNextStep`
 * presses Next step and reads the drawing (tree-view.ts's `TreeFrame`) on every animation frame the page paints
 * until the step settles. The summaries below say what happened in order, never when, so they hold at any frame
 * rate: a frame the browser skips only drops a sample in between.
 */

/** What one watched step showed: the code line marked once it settled, and the drawing on every frame, the first read before Next step was pressed. */
export interface WatchedStep {
  line: number;
  frames: TreeFrame[];
}

export class TreeFrames {
  constructor(private readonly page: Page) {}

  /**
   * From a paused point, presses Next step and reads the drawing on every animation frame until the readout shows
   * the next step with playback stopped and three frames in a row read the same. A step that hasn't settled within
   * 10 s is an error starting with `context`.
   */
  async watchNextStep(context: string): Promise<WatchedStep> {
    const toolbar = this.page.getByRole('toolbar', { name: 'Playback' });
    const handles = {
      svg: await this.page.locator('#visualiser-canvas').elementHandle(),
      next: await toolbar.getByRole('button', { name: 'Next step' }).elementHandle(),
      readout: await toolbar.locator('xpath=..').getByText(/^\s*(No steps yet|Step \d+ of \d+)\s*$/).elementHandle(),
      bar: await toolbar.elementHandle(),
    };
    await this.page.addScriptTag({ content: `window.readTreeFrame = ${READ_TREE_FRAME_SOURCE};` });
    const result = await this.page.evaluate(async ({ svg, next, readout, bar }) => {
      if (!svg || !next || !readout || !bar) return { error: 'the drawing, Next step button or step readout is missing' };
      const read = (window as unknown as { readTreeFrame: (svg: Element) => TreeFrame }).readTreeFrame;
      const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const at = /Step (\d+) of (\d+)/.exec(readout.textContent ?? '');
      if (!at) return { error: `the readout shows "${readout.textContent}", not "Step N of M"` };
      const want = `Step ${Number(at[1]) + 1} of ${at[2]}`;
      const playing = () =>
        Array.from(bar.querySelectorAll('button')).some((button) => (button.getAttribute('aria-label') ?? button.textContent ?? '').trim() === 'Pause' && button.checkVisibility());
      const frames: TreeFrame[] = [read(svg)];
      (next as HTMLElement).click();
      const started = performance.now();
      for (let same = 0; same < 3; ) {
        await frame();
        const now = read(svg);
        const stopped = (readout.textContent ?? '').trim() === want && !playing();
        same = stopped && JSON.stringify(now) === JSON.stringify(frames.at(-1)) ? same + 1 : 0;
        frames.push(now);
        if (performance.now() - started > 10_000) return { error: `Next step to ${want} hadn't settled 10 s later: the readout shows "${(readout.textContent ?? '').trim()}"` };
      }
      const marked = Array.from(document.querySelectorAll('ol[aria-label="Code for this operation"] > li')).findIndex((item) => item.getAttribute('aria-current') === 'step');
      return { line: marked + 1, frames };
    }, handles);
    if ('error' in result) throw new Error(`${context}: ${result.error}`);
    return result as WatchedStep;
  }
}

/** Each node's name in a watched step: the number it showed before the step, with `#k` when two showed the same (k from the first drawn). */
const namesOf = (frames: TreeFrame[]): string[] => {
  const numbers = frames[0].nodes.map((node) => node.number);
  return numbers.map((value, index) => (numbers.filter((other) => other === value).length > 1 ? `${value}#${numbers.slice(0, index + 1).filter((other) => other === value).length}` : value));
};

/**
 * The number shown on the node that showed `before` when the step started, frame by frame, with runs of the same
 * reading kept once: `30 shown` at full opacity, `30 part` at an opacity strictly between 0 and 1, `30 hidden` at 0.
 * A number that fades out and another that fades in reads `30 shown, 30 part, 40 part, 40 shown`.
 */
export const numberSeen = ({ frames }: WatchedStep, before: string): string[] => {
  const index = frames[0].nodes.findIndex((node) => node.number === before);
  if (index < 0) return [`(no node showed ${before} when the step started)`];
  const seen = frames.map(({ nodes }) => {
    const { number, numberOpacity: opacity } = nodes[index];
    return `${number} ${opacity >= 0.999 ? 'shown' : opacity <= 0.001 ? 'hidden' : 'part'}`;
  });
  return seen.filter((reading, at) => at === 0 || reading !== seen[at - 1]);
};

interface Change {
  what: string;
  /** The first frame that no longer showed the old state, and the first that showed the new one. */
  start: number;
  end: number;
}

/** Each change in a series of readings, one per frame, where null is a frame in between two states (moving or fading). */
const changesIn = (name: string, readings: (string | null)[]): Change[] => {
  const changes: Change[] = [];
  let last: { value: string; at: number } | null = null;
  readings.forEach((value, at) => {
    if (value === null) return;
    if (last && value !== last.value) changes.push({ what: `${name}: ${last.value} → ${value}`, start: last.at + 1, end: at });
    last = { value, at };
  });
  return changes;
};

/**
 * What moved in a watched step, in the order it happened: each edge that came to point at another node or the stub,
 * or was hidden or shown (`40’s left edge: 20 → 30`, `30’s left edge: 20 → hidden`), and the nodes moving to a new
 * layout (`the nodes move to the new layout`). An edge passing through `moving` or `fading` and coming back to the
 * same node is no change. Changes are listed by when they started; one that started in the same frame as the one
 * before it, or before that one had finished, is joined to it with `, while `, so two motions played together read as
 * one entry, even when both jumped between two frames. Only the order of the names inside such an entry is by name.
 */
export const motionOrder = ({ frames }: WatchedStep): string[] => {
  const names = namesOf(frames);
  const ends = frames[0].edges.map((_, index) =>
    frames.map(({ edges }) => {
      const { end } = edges[index];
      return end === 'moving' || end === 'fading' ? null : typeof end === 'number' ? names[end] : end;
    }),
  );
  const near = (a: TreeFrame, b: TreeFrame) => a.nodes.every((node, index) => Math.hypot(node.x - b.nodes[index].x, node.y - b.nodes[index].y) <= 0.5);
  const [first, last] = [frames[0], frames[frames.length - 1]];
  const layout = frames.map((frame) => (near(frame, first) ? 'the layout before' : near(frame, last) ? 'the new layout' : null));
  const changes = [
    ...frames[0].edges.flatMap(({ owner, side }, index) => changesIn(`${names[owner]}’s ${side} edge`, ends[index])),
    ...changesIn('the nodes', layout).map((change) => ({ ...change, what: 'the nodes move to the new layout' })),
  ].sort((p, q) => p.start - q.start || p.end - q.end || p.what.localeCompare(q.what));
  const order: { what: string; start: number; end: number }[] = [];
  for (const change of changes) {
    const previous = order.at(-1);
    const together = previous && (change.start === previous.start || change.start < previous.end);
    if (together) order[order.length - 1] = { what: `${previous.what}, while ${change.what}`, start: change.start, end: Math.max(previous.end, change.end) };
    else order.push(change);
  }
  return order.map(({ what }) => what);
};
