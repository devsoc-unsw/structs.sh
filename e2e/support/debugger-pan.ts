import { expect } from '@playwright/test';
import type { DebuggerPage } from './debugger-page';

type Point = { x: number; y: number };
type Start = 'edge' | 'pointer' | 'label' | 'background';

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

export async function dragDrawing(debuggerPage: DebuggerPage, start: Start, dx: number) {
  const { page } = debuggerPage;
  const before = await positions(debuggerPage);
  const context = `linked_list.c line 19, dragging ${start} by ${dx}px`;
  expect(Object.keys(before).sort(), `${context} needs both nodes, the edge and the list pointer and label`)
    .toEqual(['background', 'edge', 'label', 'node 2', 'node 3', 'pointer']);
  const { x, y } = before[start];
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Move through the label. Jumping to the far side in one event can miss native text selection.
  await page.mouse.move(x + dx, y, { steps: 8 });
  await page.mouse.up();
  // Let the browser paint the final pointer movement before checking for a stationary drawing.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

  const after = await positions(debuggerPage);
  expect(Object.keys(after).sort(), `${context} should leave every part visible`).toEqual(Object.keys(before).sort());
  const movement = Object.entries(before)
    .filter(([name]) => name !== 'background')
    .map(([name, from]) => ({ name, dx: after[name].x - from.x, dy: after[name].y - from.y }));
  const pan = after['node 2'].x - before['node 2'].x;
  return { movement, pan, selected: await page.evaluate(() => window.getSelection()?.toString()) };
}
