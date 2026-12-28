// @vitest-environment jsdom
import '@/test/setup';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SvgComponent from './svgComponent';

const WIDTH = 364;
const GLIDE_TIMEOUT = 5000;

/** Shows the drawing in a pane whose size changes reach the observer only through `notify`. */
function showDrawing(initialHeight: number) {
  let height = initialHeight;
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
    () => new DOMRect(0, 0, WIDTH, height)
  );
  const { container } = render(
    <SvgComponent centerCoord={{ x: 0, y: 0 }}>
      <circle />
    </SvgComponent>
  );
  return {
    resize(next: number, { notify }: { notify: boolean }) {
      height = next;
      if (!notify) return;
      act(() => callback([], {} as ResizeObserver));
    },
    viewHeight: () =>
      Number(container.querySelector('svg')?.getAttribute('viewBox')?.split(' ')[3]),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the debugger drawing in a resized pane', () => {
  it('fits a pane that grew back during the glide even when the observer missed it', async () => {
    const drawing = showDrawing(638);
    drawing.resize(638, { notify: true });
    drawing.resize(618, { notify: true });
    drawing.resize(638, { notify: false });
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
