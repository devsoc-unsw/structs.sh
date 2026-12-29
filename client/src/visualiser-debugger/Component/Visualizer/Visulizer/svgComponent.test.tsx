// @vitest-environment jsdom
import '@/test/setup';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DrawnNode } from './homeView';
import SvgComponent from './svgComponent';

const GLIDE_TIMEOUT = 5000;

/** Nine nodes 200 apart, "list" on the first, as long_list.c draws them: room -70..1710 x -140..170. */
const NINE: readonly DrawnNode[] = Object.freeze(
  Array.from({ length: 9 }, (_, i) =>
    Object.freeze({ x: 200 * i, y: 0, names: Object.freeze(i === 0 ? ['list'] : []) })
  )
);

/** Shows the drawing in a pane whose size changes reach the observer only through `notify`. */
function showDrawing(initial: { width: number; height: number }, nodes: readonly DrawnNode[] = []) {
  let pane = initial;
  let callback: ResizeObserverCallback = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: ResizeObserverCallback) {
        callback = cb;
      }

      observe() {}

      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, pane.width, pane.height)
  );
  const { container } = render(
    <SvgComponent nodes={nodes}>
      <circle />
    </SvgComponent>
  );
  const svg = () => container.querySelector('svg') as SVGSVGElement;
  return {
    svg,
    resize(next: { width: number; height: number }, { notify }: { notify: boolean }) {
      pane = next;
      if (!notify) return;
      act(() => callback([], {} as ResizeObserver));
    },
    viewBox: () => (svg().getAttribute('viewBox') ?? '').split(' ').map(Number),
    viewHeight: () => Number(svg().getAttribute('viewBox')?.split(' ')[3]),
    label: () => screen.getByText(/^\d+%$/).textContent,
  };
}

/** Waits until the viewBox is `expected`, each number within 0.5. */
async function expectViewBox(
  drawing: ReturnType<typeof showDrawing>,
  expected: number[],
  context: string
) {
  await waitFor(
    () => {
      const seen = drawing.viewBox();
      expect(
        seen.length === 4 && seen.every((value, i) => Math.abs(value - expected[i]) <= 0.5),
        `${context}: the viewBox should settle at ${expected.map((n) => n.toFixed(2)).join(' ')}, seen ${seen.join(' ')}`
      ).toBe(true);
    },
    { timeout: GLIDE_TIMEOUT }
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the debugger drawing in a resized pane', () => {
  it('fits a pane that grew back during the glide even when the observer missed it', async () => {
    const drawing = showDrawing({ width: 364, height: 638 });
    drawing.resize({ width: 364, height: 638 }, { notify: true });
    drawing.resize({ width: 364, height: 618 }, { notify: true });
    drawing.resize({ width: 364, height: 638 }, { notify: false });
    // The glide down from the initial size passes 1276, so first see it go below.
    await waitFor(
      () =>
        expect(
          drawing.viewHeight(),
          'the locked view should first glide towards 2 x 618 units, the last reported size'
        ).toBeLessThan(1250),
      { timeout: GLIDE_TIMEOUT }
    );
    await waitFor(
      () =>
        expect(
          drawing.viewHeight(),
          'pane 638 -> 618 -> 638px with the last change unreported: the locked view should settle at 2 x 638 units high'
        ).toBeCloseTo(1276),
      { timeout: GLIDE_TIMEOUT }
    );
  }, 15_000);
});

// The phone pane 364x638 shows 1000 x 1752.75 at 100%. The 1780-wide room needs
// 1000 / 1780 = 56.18%: a viewBox 1780 x 1276 * 1.78 = 2271.28, centred on the
// room's middle x 820 and the mean y 0.
const PHONE = { width: 364, height: 638 };
const PHONE_HOME = [-70, -1135.64, 1780, 2271.28];

describe('the debugger drawing locked on a drawing too big for 100%', () => {
  it('zooms out to show it all and says so in the label', async () => {
    const drawing = showDrawing(PHONE, NINE);
    drawing.resize(PHONE, { notify: true });
    expect(
      drawing.label(),
      'nine nodes in a 364x638 pane, locked: the label should show the rounded 56.18%'
    ).toBe('56%');
    await expectViewBox(drawing, PHONE_HOME, 'nine nodes in a 364x638 pane, locked');
    expect(
      drawing.label(),
      'nine nodes in a 364x638 pane, after the glide: the label should still show 56%'
    ).toBe('56%');
  }, 15_000);

  it('unlocking keeps the view and the label; the wheel goes on from there; locking returns', async () => {
    const drawing = showDrawing(PHONE, NINE);
    drawing.resize(PHONE, { notify: true });
    await expectViewBox(drawing, PHONE_HOME, 'nine nodes in a 364x638 pane, before unlocking');
    const before = drawing.viewBox();

    fireEvent.click(screen.getByRole('button', { name: 'Unlock Visualizer View' }));
    expect(
      drawing.label(),
      'nine nodes at 56.18%, just unlocked: the label should still show 56%'
    ).toBe('56%');
    expect(
      drawing.viewBox(),
      'nine nodes at 56.18%, just unlocked: the viewBox should not move'
    ).toEqual(before);

    fireEvent.wheel(drawing.svg(), { deltaY: -100 });
    expect(
      drawing.label(),
      'one notch in from 56.18% unlocked should give 58.71%, shown as 59%'
    ).toBe('59%');
    // 1780 / 1.045 = 1703.35 and 2271.28 / 1.045 = 2173.47 round (820, 0).
    await expectViewBox(
      drawing,
      [820 - 1703.35 / 2, -2173.47 / 2, 1703.35, 2173.47],
      'one notch in from the unlocked 56.18%'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lock Visualizer View' }));
    expect(drawing.label(), 'locking again should show the home 56% at once').toBe('56%');
    await expectViewBox(drawing, PHONE_HOME, 'locking again after a notch in');
  }, 20_000);

  it('a resize refits the locked view', async () => {
    const drawing = showDrawing(PHONE, NINE);
    drawing.resize(PHONE, { notify: true });
    await expectViewBox(drawing, PHONE_HOME, 'nine nodes in a 364x638 pane');
    // 728x638 shows 1456 x 1276 at 100%: 1456 / 1780 = 81.8%, a viewBox 1780 x 1560 round (820, 0).
    drawing.resize({ width: 728, height: 638 }, { notify: true });
    expect(
      drawing.label(),
      'nine nodes, the pane widened to 728x638: the label should show 82%'
    ).toBe('82%');
    await expectViewBox(
      drawing,
      [-70, -780, 1780, 1560],
      'nine nodes, the pane widened to 728x638'
    );
  }, 15_000);

  it('a drawing that fits stays at 100% on its mean', async () => {
    const three = [0, 1, 2].map((i) => ({ x: 200 * i, y: 0, names: i === 0 ? ['list'] : [] }));
    const drawing = showDrawing(PHONE, three);
    drawing.resize(PHONE, { notify: true });
    expect(
      drawing.label(),
      'three nodes in a 364x638 pane fit, so the label should show 100%'
    ).toBe('100%');
    // At 100% the viewBox is 1000 x 1276 round the mean (200, 0).
    await expectViewBox(drawing, [-300, -638, 1000, 1276], 'three nodes in a 364x638 pane');
  }, 15_000);
});
