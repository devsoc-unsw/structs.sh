import { expect, type Page } from '@playwright/test';

/**
 * Where a stage's camera points: the translate (CSS pixels) and scale its `<svg>` is drawn with, as set in the
 * svg's inline `transform: translate(Xpx, Ypx) scale(S)`. `fitted` is false while the stage hides its drawing
 * before its first fit (no transform, opacity 0).
 */
export interface StageCamera {
  /** The stage's accessible name, up to the first full stop (for example "Merge sort drawing"). */
  stage: string;
  fitted: boolean;
  x: number;
  y: number;
  scale: number;
}

const STAGES = '[role="application"][aria-roledescription="drawing"]';

/** `"Merge sort drawing" translate(12.5, -64.25) scale(0.9312)` for each stage, for failure messages. */
export const describeCameras = (cameras: readonly StageCamera[]): string =>
  cameras.length === 0
    ? '(no stage)'
    : cameras.map((c) => (c.fitted ? `"${c.stage}" translate(${c.x}, ${c.y}) scale(${c.scale})` : `"${c.stage}" not fitted yet`)).join('; ');

/**
 * How `actual` differs from `expected`: a stage missing or not fitted, its translate more than `px` CSS pixels
 * off on either axis, or its scale more than `scale` off. Empty when the same.
 */
export const cameraDifferences = (
  expected: readonly StageCamera[],
  actual: readonly StageCamera[],
  { px = 1, scale = 0.001 }: { px?: number; scale?: number } = {},
): string[] => {
  const differences: string[] = [];
  for (let i = 0; i < Math.max(expected.length, actual.length); i += 1) {
    const [want, got] = [expected[i], actual[i]];
    const off =
      !want || !got || want.stage !== got.stage || want.fitted !== got.fitted ||
      Math.abs(want.x - got.x) > px || Math.abs(want.y - got.y) > px || Math.abs(want.scale - got.scale) > scale;
    if (off) differences.push(`stage ${i + 1}: expected ${describeCameras(want ? [want] : [])}, got ${describeCameras(got ? [got] : [])}`);
  }
  return differences;
};

/**
 * Reads and waits for the camera of every stage (elements with `role="application"` and
 * `aria-roledescription="drawing"`) on the page, on /crumbs and the visualiser pages.
 */
export class StageCameras {
  constructor(readonly page: Page) {}

  /** Every stage's camera now, in page order. */
  async read(): Promise<StageCamera[]> {
    return this.page.locator(STAGES).evaluateAll((apps) =>
      apps.map((app) => {
        const stage = (app.getAttribute('aria-label') ?? '').split('.')[0];
        const transform = app.querySelector('svg')?.style.transform ?? '';
        const match = /translate\(\s*(-?[\d.e+-]+)px,\s*(-?[\d.e+-]+)px\)\s*scale\(\s*(-?[\d.e+-]+)\s*\)/.exec(transform);
        if (!match) return { stage, fitted: false, x: 0, y: 0, scale: 0 };
        const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;
        return { stage, fitted: true, x: round(Number(match[1]), 2), y: round(Number(match[2]), 2), scale: round(Number(match[3]), 5) };
      }),
    );
  }

  /**
   * Waits until playback is not playing and every stage's camera is fitted and unchanged over four reads, each
   * two animation frames after a 150 ms wait (so a fit that lands frames after a layout has had its turn), then
   * returns the cameras.
   */
  async settled(context: string): Promise<StageCamera[]> {
    await expect(this.page.locator(STAGES).first(), `${context}: the page should draw at least one stage`).toBeVisible();
    const pause = this.page.getByRole('toolbar', { name: 'Playback' }).getByRole('button', { name: 'Pause', exact: true });
    const reads: string[] = [];
    let cameras: StageCamera[] = [];
    await expect
      .poll(
        async () => {
          await this.page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          const playing = await pause.isVisible();
          cameras = await this.read();
          reads.push(playing ? 'playing' : JSON.stringify(cameras));
          const last = reads.slice(-4);
          return last.length === 4 && !playing && cameras.every((c) => c.fitted) && last.every((r) => r === last[0]);
        },
        {
          intervals: [150],
          timeout: 15_000,
          message: `${context}: playback should be paused or ended and every stage's camera fitted and unchanged over four reads`,
        },
      )
      .toBe(true);
    return cameras;
  }
}
