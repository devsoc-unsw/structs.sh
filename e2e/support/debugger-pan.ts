import { expect } from '@playwright/test';
import type { DebuggerPage } from './debugger-page';

type Point = { x: number; y: number };
type Start = 'edge' | 'pointer' | 'label' | 'background';
/**
 * How the pointer gets to the end: straight there, out below the svg and along
 * outside it first, or halfway and then the last move and the release in one
 * task, so no frame runs between them.
 */
export type DragRoute = 'straight' | 'outside' | 'lastMove';

const twoFrames = (page: DebuggerPage['page']) =>
  page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

/** The end of a drag reaches the viewBox over a few frames, so wait until it has kept still for three. */
const viewSettled = ({ visualiser }: DebuggerPage) =>
  visualiser.locator('svg:has(circle)').evaluate(async (svg) => {
    let last = svg.getAttribute('viewBox');
    for (let still = 0; still < 3;) {
      await new Promise(requestAnimationFrame);
      const now = svg.getAttribute('viewBox');
      still = now === last ? still + 1 : 0;
      last = now;
    }
  });

async function moveAndReleaseAt({ visualiser }: DebuggerPage, to: Point) {
  await visualiser.locator('svg:has(circle)').evaluate((svg, { x, y }) => {
    const target = svg.ownerDocument.elementFromPoint(x, y) ?? svg;
    const init = { bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y };
    target.dispatchEvent(new PointerEvent('pointermove', { ...init, button: -1, buttons: 1 }));
    target.dispatchEvent(new PointerEvent('pointerup', { ...init, button: 0, buttons: 0 }));
  }, to);
}

/** Screen positions in the two-node list. Faded-out groups from earlier steps can still be in the SVG. */
async function positions(debuggerPage: DebuggerPage) {
  return debuggerPage.visualiser.locator('svg:has(circle)').evaluate((svg) => {
    const centre = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    };
    const parts: Record<string, Point> = {};
    for (const group of svg.querySelectorAll('g')) {
      if (!group.checkVisibility({ opacityProperty: true })) continue;
      const circle = group.querySelector(':scope > circle');
      const line = group.querySelector(':scope > line');
      const text = group.querySelector(':scope > text');
      if (circle && text) parts[`node ${text.textContent}`] = centre(circle);
      if (line && !text) parts.edge = centre(line);
      if (line && text?.textContent === 'list') {
        parts.pointer = centre(line);
        parts.label = centre(text);
        parts.background = { x: text.getBoundingClientRect().left - 6, y: parts.label.y };
      }
    }
    return parts;
  });
}

export function drawingLockButton({ page }: DebuggerPage, action: 'Lock' | 'Unlock') {
  return page.getByRole('button', { name: `${action} Visualizer View`, exact: true });
}

export async function unlockDrawing(debuggerPage: DebuggerPage) {
  await drawingLockButton(debuggerPage, 'Unlock').click();
  await expect(drawingLockButton(debuggerPage, 'Lock'),
    'after unlocking the debugger drawing, the control should offer to lock it').toBeVisible();
}

export async function lockDrawing(debuggerPage: DebuggerPage) {
  await drawingLockButton(debuggerPage, 'Lock').click();
  await expect(drawingLockButton(debuggerPage, 'Unlock'),
    'after locking the debugger drawing, the control should offer to unlock it').toBeVisible();
}

export async function zoomDrawingIn({ page, visualiser }: DebuggerPage) {
  await visualiser.locator('svg:has(circle)').hover();
  await page.mouse.wheel(0, -100);
  await expect(visualiser.getByText('105%', { exact: true }),
    'one wheel notch in from 100% should show 105%').toBeVisible();
}

/** mouse.wheel can return before delivery. For an unchanged view, wait for the SVG to receive and paint it. */
export async function wheelDrawing({ page, visualiser }: DebuggerPage, deltaX: number, deltaY: number) {
  const drawing = visualiser.locator('svg:has(circle)');
  await drawing.hover();
  const observer = await drawing.evaluateHandle((svg) => ({
    painted: new Promise<void>((resolve) => {
      svg.addEventListener('wheel', () => requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        { capture: true, once: true, passive: true });
    }),
  }));
  try {
    await page.mouse.wheel(deltaX, deltaY);
    await observer.evaluate(({ painted }) => painted);
  } finally {
    await observer.dispose();
  }
}

export async function shrinkDrawingPane({ visualiser }: DebuggerPage, pixels: number) {
  await visualiser.evaluate((pane, amount) => {
    pane.style.height = `calc(100% - ${amount}px)`;
  }, pixels);
}

export async function drawingSize({ visualiser }: DebuggerPage) {
  return visualiser.locator('svg:has(circle)').evaluate((svg) => {
    const { width, height } = svg.getBoundingClientRect();
    return { width, height };
  });
}

export async function drawingView({ visualiser }: DebuggerPage) {
  const box = await visualiser.locator('svg:has(circle)').evaluate((svg: SVGSVGElement) => {
    const { x, y, width, height } = svg.viewBox.baseVal;
    return { x, y, width, height };
  });
  return { ...box, zoom: await visualiser.getByText(/^\d+%$/).innerText() };
}

export async function dragDrawing(
  debuggerPage: DebuggerPage, start: Start, dx: number, { dy = 0, route = 'straight' }: { dy?: number; route?: DragRoute } = {},
) {
  const { page } = debuggerPage;
  const before = await positions(debuggerPage);
  const context = `linked_list.c line 19, dragging ${start} by (${dx}, ${dy})px ${route}`;
  expect(Object.keys(before).sort(), `${context} needs both nodes, the edge and the list pointer and label`)
    .toEqual(['background', 'edge', 'label', 'node 2', 'node 3', 'pointer']);
  const { x, y } = before[start];
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (route === 'outside') {
    const svg = await debuggerPage.visualiser.locator('svg:has(circle)').boundingBox();
    const below = svg ? svg.y + svg.height + 20 : 0;
    expect(svg && below < (page.viewportSize()?.height ?? 0), `${context} needs room below the ${JSON.stringify(svg)} svg`).toBe(true);
    await page.mouse.move(x, below, { steps: 8 });
    await page.mouse.move(x + dx, below, { steps: 8 });
  }
  if (route === 'lastMove') {
    await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 8 });
    // The drag has started and taken the moves so far.
    await twoFrames(page);
    await moveAndReleaseAt(debuggerPage, { x: x + dx, y: y + dy });
  } else {
    // Move through the label. Jumping to the far side in one event can miss native text selection.
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
  }
  await page.mouse.up();
  await viewSettled(debuggerPage);

  const after = await positions(debuggerPage);
  expect(Object.keys(after).sort(), `${context} should leave every part visible`).toEqual(Object.keys(before).sort());
  const movement = Object.entries(before)
    .filter(([name]) => name !== 'background')
    .map(([name, from]) => ({ name, dx: after[name].x - from.x, dy: after[name].y - from.y }));
  const pan = after['node 2'].x - before['node 2'].x;
  return { movement, pan, selected: await page.evaluate(() => window.getSelection()?.toString()) };
}
