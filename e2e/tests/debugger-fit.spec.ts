// B50: locked, the debugger's drawing shows all of itself, zoomed out as far as
// it must (never past 100% in, never below 25%), and the percent label says
// how far. long_list.c prepends 3 nodes before line 18 and 9 before line 20;
// the list is drawn in a row, 200 apart, with "list" under the first node.
import { MobileDebugger } from '../support/debugger-mobile';
import type { DebuggerPage } from '../support/debugger-page';
import { drawingFit, settledDrawingView } from '../support/debugger-fit';
import { drawingSize, drawingView, unlockDrawing, wheelDrawing } from '../support/debugger-pan';
import { expect, test } from '../support/test';

const THREE = ['1', '2', '3'];
const NINE = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

async function openLongList(debuggerPage: DebuggerPage, line: 18 | 20, mobile?: MobileDebugger) {
  await debuggerPage.openProgram('long_list.c');
  await mobile?.select('Diagram');
  await debuggerPage.startSession();
  await debuggerPage.stepUntilLine(line, 150);
  const values = line === 18 ? THREE : NINE;
  expect((await debuggerPage.settledCircles()).nodes, `long_list.c line ${line} should draw the nodes ${values.join(', ')}`)
    .toEqual(values);
  return values;
}

/** Waits until every node in `values` and `names` is seen, and none of `checked` is outside the svg. */
async function expectWholeDrawing(debuggerPage: DebuggerPage, values: string[], names: string[], context: string) {
  const wanted = [...values.map((value) => `node ${value}`), ...names];
  await expect.poll(async () => {
    const { seen, outside } = await drawingFit(debuggerPage);
    return { missing: wanted.filter((part) => !seen.includes(part)), outside: outside.filter((part) => wanted.includes(part)) };
  }, {
    message: `${context}: locked, ${wanted.join(', ')} should all be drawn inside the svg once the 1.25s glide ends`,
    timeout: 10_000,
  }).toEqual({ missing: [], outside: [] });
}

/** The scale the viewBox is at: its width at 100% is 2 * max(svg width, 500). */
async function viewScale(debuggerPage: DebuggerPage, width: number) {
  const pane = await drawingSize(debuggerPage);
  return (100 * 2 * Math.max(pane.width, 500)) / width;
}

test.describe('1280x800 debugger drawing fit', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('nine nodes are all in view, zoomed out below 100%', async ({ debuggerPage }) => {
    const values = await openLongList(debuggerPage, 20);
    const context = '1280x800, long_list.c line 20 with nine nodes';
    await expectWholeDrawing(debuggerPage, values, ['list'], context);
    const view = await settledDrawingView(debuggerPage);
    const percent = Number.parseInt(view.zoom, 10);
    expect(percent, `${context}: the label ${view.zoom} should show the drawing zoomed out below 100%`).toBeLessThan(100);
    expect(percent, `${context}: the label ${view.zoom} should not go below the 25% limit`).toBeGreaterThanOrEqual(25);
    const scale = await viewScale(debuggerPage, view.width);
    expect(view.zoom, `${context}: the label should be the rounded scale of the ${view.width.toFixed(1)}-wide viewBox, ${scale.toFixed(2)}%`)
      .toBe(`${Math.round(scale)}%`);
  });

  test('three nodes fit at 100%', async ({ debuggerPage }) => {
    const values = await openLongList(debuggerPage, 18);
    const context = '1280x800, long_list.c line 18 with three nodes';
    await expectWholeDrawing(debuggerPage, values, ['list'], context);
    const view = await settledDrawingView(debuggerPage);
    expect(view.zoom, `${context}: a drawing that fits should be shown at 100%`).toBe('100%');
    expect(await viewScale(debuggerPage, view.width), `${context}: the viewBox should be at 100% too`).toBeCloseTo(100, 6);
  });

  test('unlocking keeps the view and label, and one wheel notch in zooms by 1.045 from there', async ({ debuggerPage }) => {
    const values = await openLongList(debuggerPage, 20);
    const context = '1280x800, long_list.c line 20 with nine nodes';
    await expectWholeDrawing(debuggerPage, values, ['list'], context);
    const home = await settledDrawingView(debuggerPage);
    await unlockDrawing(debuggerPage);
    expect(await drawingView(debuggerPage), `${context}: unlocking at ${home.zoom} should leave the viewBox and label as they were`)
      .toEqual(home);

    const scale = (await viewScale(debuggerPage, home.width)) * 1.045;
    await wheelDrawing(debuggerPage, 0, -100);
    const width = home.width / 1.045;
    const height = home.height / 1.045;
    await expect.poll(() => drawingView(debuggerPage), {
      message: `${context}: one wheel notch in from ${home.zoom} should give ${scale.toFixed(2)}%, the viewBox divided by 1.045 round the same centre`,
    }).toEqual({
      x: expect.closeTo(home.x + (home.width - width) / 2, 1),
      y: expect.closeTo(home.y + (home.height - height) / 2, 1),
      width: expect.closeTo(width, 1),
      height: expect.closeTo(height, 1),
      zoom: `${Math.round(scale)}%`,
    });
  });
});

test.describe('phone debugger drawing fit', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('nine nodes are all in view', async ({ debuggerPage }) => {
    const values = await openLongList(debuggerPage, 20, new MobileDebugger(debuggerPage));
    const context = '390x844 phone, long_list.c line 20 with nine nodes';
    await expectWholeDrawing(debuggerPage, values, [], context);
    const view = await settledDrawingView(debuggerPage);
    expect(Number.parseInt(view.zoom, 10), `${context}: the label ${view.zoom} should show the drawing zoomed out below 100%`).toBeLessThan(100);
  });
});
