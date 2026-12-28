import { MobileDebugger } from '../support/debugger-mobile';
import type { DebuggerPage } from '../support/debugger-page';
import {
  dragDrawing, drawingLockButton, drawingSize, drawingView, lockDrawing, shrinkDrawingPane, unlockDrawing, wheelDrawing, zoomDrawingIn,
  type DragRoute,
} from '../support/debugger-pan';
import { expect, test } from '../support/test';

async function openList(debuggerPage: DebuggerPage, mobile?: MobileDebugger) {
  await debuggerPage.openProgram('linked_list.c');
  await mobile?.select('Diagram');
  await debuggerPage.startSession();
  await debuggerPage.stepUntilLine(19);
  expect(await debuggerPage.settledPointerLabels(1500), 'linked_list.c line 19 should show list pointing at 2')
    .toEqual([{ name: 'list', node: '2' }]);
}

/** Drags beside list by (dx, dy)px; the parts of the drawing that did not move with the pointer, within 1px on each axis. */
async function pointerMisses(debuggerPage: DebuggerPage, dx: number, dy: number, route?: DragRoute) {
  const { movement } = await dragDrawing(debuggerPage, 'background', dx, { dy, route });
  return movement
    .filter((part) => Math.abs(part.dx - dx) > 1 || Math.abs(part.dy - dy) > 1)
    .map((part) => `${part.name} moved (${part.dx.toFixed(1)}, ${part.dy.toFixed(1)})px`);
}

async function expectResizedDrawing(debuggerPage: DebuggerPage, viewport: { width: number; height: number }, scale: number) {
  const before = await drawingView(debuggerPage);
  const context = `linked_list.c line 19 at ${scale}%, resizing to ${viewport.width}x${viewport.height}`;
  await debuggerPage.page.setViewportSize(viewport);
  const pane = await drawingSize(debuggerPage);
  const width = 2 * Math.max(500, pane.width) * 100 / scale;
  const height = 2 * Math.max(500, pane.height) * 100 / scale;
  expect(height, `${context} should grow the drawing beyond its previous viewBox height`).toBeGreaterThan(before.height);
  await expect.poll(() => drawingView(debuggerPage), {
    message: `${context} should fit the ${pane.width}x${pane.height} SVG while keeping the view centre and zoom`,
  }).toEqual({
    x: expect.closeTo(before.x + (before.width - width) / 2),
    y: expect.closeTo(before.y + (before.height - height) / 2),
    width: expect.closeTo(width),
    height: expect.closeTo(height),
    zoom: `${Math.round(scale)}%`,
  });
}

test.describe('desktop debugger drawing resize', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('a locked view stays centred on the list at 100%', async ({ debuggerPage }) => {
    await openList(debuggerPage);
    await expectResizedDrawing(debuggerPage, { width: 1900, height: 1300 }, 100);
    await expect(drawingLockButton(debuggerPage, 'Unlock'), 'enlarging the desktop should keep the list locked').toBeVisible();
  });

  test('an unlocked view keeps the panned centre and exact zoom', async ({ debuggerPage }) => {
    await openList(debuggerPage);
    await unlockDrawing(debuggerPage);
    const { pan } = await dragDrawing(debuggerPage, 'background', 80);
    expect(Math.abs(pan - 80), `dragging 80px right should move the drawing 80px before resizing, moved ${pan}px`).toBeLessThanOrEqual(1);
    await zoomDrawingIn(debuggerPage);
    await expectResizedDrawing(debuggerPage, { width: 1900, height: 1300 }, 100 * 1.045);
    await expect(drawingLockButton(debuggerPage, 'Lock'), 'enlarging the desktop should keep the panned list unlocked').toBeVisible();
  });
});

test.describe('phone debugger drawing resize', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('a taller Diagram pane keeps the locked list centred at 100%', async ({ debuggerPage }) => {
    await openList(debuggerPage, new MobileDebugger(debuggerPage));
    await expectResizedDrawing(debuggerPage, { width: 390, height: 944 }, 100);
    await expect(drawingLockButton(debuggerPage, 'Unlock'), 'a taller phone should keep the list locked').toBeVisible();
  });

  test('the Diagram pane shrinks without a window resize and keeps the locked list centred', async ({ debuggerPage }) => {
    await openList(debuggerPage, new MobileDebugger(debuggerPage));
    const original = await drawingSize(debuggerPage);
    const before = await drawingView(debuggerPage);
    const context = 'linked_list.c line 19 at 390x844, shrinking only the Diagram pane by 20px';
    await shrinkDrawingPane(debuggerPage, 20);
    const pane = await drawingSize(debuggerPage);
    expect(pane, `${context} should shorten the SVG without changing its width`)
      .toEqual({ width: original.width, height: original.height - 20 });
    await expect.poll(() => drawingView(debuggerPage), {
      message: `${context} should fit the ${pane.height}px SVG at 100% and preserve the view centre`,
    }).toEqual({
      ...before,
      y: expect.closeTo(before.y + before.height / 2 - pane.height),
      height: expect.closeTo(2 * pane.height),
      zoom: '100%',
    });
  });
});

for (const { name, use, mobile } of [
  { name: '1280x800 desktop', use: { viewport: { width: 1280, height: 800 } } },
  { name: '1900x1300 desktop', use: { viewport: { width: 1900, height: 1300 } } },
  { name: '390x844 phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, mobile: true },
]) {
  test.describe(`${name} debugger drawing drag`, () => {
    test.use(use);

    test('the drawing stays under the pointer at 100% and zoomed in', async ({ debuggerPage }) => {
      await openList(debuggerPage, mobile ? new MobileDebugger(debuggerPage) : undefined);
      await unlockDrawing(debuggerPage);
      expect(await pointerMisses(debuggerPage, 80, 40),
        `${name}, linked_list.c line 19 at 100%: dragging by (80, 40)px should move every part by the same`).toEqual([]);
      await zoomDrawingIn(debuggerPage);
      // The nodes redraw for a moment after a zoom; drag once they have stopped.
      await debuggerPage.settledCircles(300);
      expect(await pointerMisses(debuggerPage, -80, -40),
        `${name}, linked_list.c line 19 at 105%: dragging by (-80, -40)px should move every part by the same`).toEqual([]);
    });
  });
}

test.describe('debugger drawing drag that leaves the pane or ends at once', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test.beforeEach(async ({ debuggerPage }) => {
    await openList(debuggerPage);
    await unlockDrawing(debuggerPage);
  });

  test('dragging out below the pane, sideways outside it and back keeps the drawing under the pointer', async ({ debuggerPage }) => {
    expect(await pointerMisses(debuggerPage, 60, 30, 'outside'),
      '1280x800: dragging out below the pane, 60px right outside it and back in to (60, 30)px should move every part by (60, 30)px')
      .toEqual([]);
  });

  test('the last move before the release counts', async ({ debuggerPage }) => {
    expect(await pointerMisses(debuggerPage, 80, 40, 'lastMove'),
      '1280x800: dragging (40, 20)px, then the last (40, 20)px move and the release in one task, should move every part by (80, 40)px')
      .toEqual([]);
  });
});

test.describe('debugger drawing pan', () => {
  test.beforeEach(async ({ debuggerPage }) => {
    await openList(debuggerPage);
  });

  test('vertical wheel zooms only when unlocked without passive listener errors', async ({ debuggerPage, page }) => {
    // Chrome reports passive listener errors through the Log domain, outside console.error.
    const session = await page.context().newCDPSession(page);
    const errors: string[] = [];
    session.on('Log.entryAdded', ({ entry }) => {
      if (/preventDefault.*passive/i.test(entry.text)) errors.push(entry.text);
    });
    try {
      await session.send('Log.enable');
      const home = await drawingView(debuggerPage);
      await wheelDrawing(debuggerPage, 0, -100);
      expect(await drawingView(debuggerPage), 'wheel up while locked should leave the whole view unchanged').toEqual(home);

      await unlockDrawing(debuggerPage);
      await zoomDrawingIn(debuggerPage);
      await expect.poll(async () => (await drawingView(debuggerPage)).width, {
        message: 'wheel up while unlocked should narrow the viewBox at 105%',
      }).toBeLessThan(home.width);
      await wheelDrawing(debuggerPage, 0, 100);
      await expect.poll(() => drawingView(debuggerPage), {
        message: 'wheel down from 105% should restore the original viewBox and 100% label',
      }).toEqual(home);
      await session.send('Log.disable');
      expect(errors, 'locked and unlocked wheel events should produce no passive preventDefault errors').toEqual([]);
    } finally {
      await session.detach();
    }
  });

  test('horizontal wheel leaves the unlocked zoom and viewBox unchanged at 100% and 105%', async ({ debuggerPage }) => {
    await unlockDrawing(debuggerPage);
    const home = await drawingView(debuggerPage);
    expect(home.zoom, 'the unlocked list should start at 100%').toBe('100%');
    await wheelDrawing(debuggerPage, 100, 0);
    expect(await drawingView(debuggerPage), 'scrolling right at 100% should leave the drawing still').toEqual(home);

    await zoomDrawingIn(debuggerPage);
    await expect.poll(async () => (await drawingView(debuggerPage)).width, {
      message: 'the viewBox should finish zooming in before scrolling left at 105%',
    }).toBeLessThan(home.width);
    const zoomed = await drawingView(debuggerPage);
    await wheelDrawing(debuggerPage, -100, 0);
    expect(await drawingView(debuggerPage), 'scrolling left at 105% should leave the drawing still').toEqual(zoomed);
  });

  test('relocking after each pan without stepping restores the original centre at 100%', async ({ debuggerPage }) => {
    const home = await drawingView(debuggerPage);
    expect(home.zoom, 'the locked list should start at 100%').toBe('100%');
    for (const round of [1, 2]) {
      await unlockDrawing(debuggerPage);
      const { pan } = await dragDrawing(debuggerPage, 'background', 80);
      expect(Math.abs(pan - 80), `round ${round}: dragging 80px right should move the drawing 80px, moved ${pan}px`).toBeLessThanOrEqual(1);
      await zoomDrawingIn(debuggerPage);
      await lockDrawing(debuggerPage);
      await expect.poll(() => drawingView(debuggerPage), {
        message: `round ${round}: relocking at line 19 should restore the original centre and 100% zoom`,
      }).toEqual(home);
    }
  });

  test('while locked, dragging an arrow or pointer name leaves the drawing still', async ({ debuggerPage }) => {
    for (const start of ['edge', 'pointer', 'label'] as const) {
      const { movement } = await dragDrawing(debuggerPage, start, 72);
      for (const { name, dx, dy } of movement) {
        expect(Math.hypot(dx, dy), `locked, dragging ${start} 72px right should leave ${name} in place`).toBeLessThan(1);
      }
    }
  });

  test('unlocked, dragging either arrow or the pointer name pans every part together', async ({ debuggerPage }) => {
    await unlockDrawing(debuggerPage);
    for (const [start, distance] of [['edge', 72], ['pointer', -72], ['label', 72]] as const) {
      const { movement, pan, selected } = await dragDrawing(debuggerPage, start, distance);
      const context = `unlocked, dragging ${start} by ${distance}px`;
      expect(Math.abs(pan - distance), `${context} should move the drawing ${distance}px, moved ${pan}px`).toBeLessThanOrEqual(1);
      for (const { name, dx, dy } of movement) {
        expect(Math.hypot(dx - pan, dy), `${context} should move ${name} horizontally by ${pan}px too`).toBeLessThan(1);
      }
      expect(selected, `${context} should leave no text selected`).toBe('');
    }
  });

  test('panning from beside list across the label leaves no selection to intercept another pan', async ({ debuggerPage }) => {
    await unlockDrawing(debuggerPage);
    const first = await dragDrawing(debuggerPage, 'background', 90);
    expect(Math.abs(first.pan - 90), `dragging 90px right across list should move the drawing 90px, moved ${first.pan}px`).toBeLessThanOrEqual(1);
    expect(first.selected, 'panning across list should leave no selected text').toBe('');
    const second = await dragDrawing(debuggerPage, 'background', -90);
    expect(Math.abs(second.pan + 90), `a second 90px drag left beside list should move the drawing -90px, moved ${second.pan}px`).toBeLessThanOrEqual(1);
    expect(second.selected, 'panning back beside list should leave no selected text').toBe('');
  });
});

test('zooming immediately after unlocking survives the rest of the centring glide', async ({ debuggerPage, page }) => {
  await page.clock.install();
  await openList(debuggerPage);
  const home = await drawingView(debuggerPage);
  await unlockDrawing(debuggerPage);
  await zoomDrawingIn(debuggerPage);
  await page.clock.pauseAt(new Date(Date.now() + 2000));
  const zoomed = await drawingView(debuggerPage);

  await lockDrawing(debuggerPage);
  await page.clock.runFor(320);
  const gliding = await drawingView(debuggerPage);
  expect(gliding.width, 'relocking from 105% should have started zooming out').toBeGreaterThan(zoomed.width);
  expect(gliding.width, 'the view should still be moving towards 100%').toBeLessThan(home.width);
  await unlockDrawing(debuggerPage);
  await zoomDrawingIn(debuggerPage);
  // Advance beyond the original 1.25s glide, including every intervening frame.
  await page.clock.runFor(1500);
  expect(await drawingView(debuggerPage), 'the SVG should still match the 105% label after the glide').toEqual(zoomed);
});
