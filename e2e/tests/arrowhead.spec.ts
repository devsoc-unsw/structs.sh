import { test, expect } from '@playwright/test';
import { ListDrawing } from '../support/list-drawing';
import { TreeDrawing } from '../support/tree-steps';

test('list and tree readers flag arrowheads that do not follow their edges', async ({ page }) => {
  const list = new ListDrawing(page);
  const tree = new TreeDrawing(page);
  for (const [attribute, expected] of [
    ['orient="auto"', []],
    ['orient="180"', ['arrowhead orient 180']],
    ['', ['arrowhead orient 0']],
  ] as const) {
    await page.setContent(`<svg id="visualiser-canvas" width="300" height="200">
      <defs><marker id="tip" ${attribute} markerUnits="userSpaceOnUse"
        markerWidth="15" markerHeight="15" refX="7.5" refY="7.5">
        <path d="M0 0L15 7.5L0 15Z" /></marker></defs>
      <text>head</text><path d="M60 10L20 80" stroke="black" marker-end="url(#tip)" />
      <line x1="150" y1="10" x2="110" y2="80" stroke="black" marker-end="url(#tip)" />
    </svg>`);
    const arrows = [(await list.view()).headArrow, (await tree.view()).edges[0]];
    const marks = arrows.map((arrow) => arrow?.marks.filter((mark) => mark.startsWith('arrowhead orient')));
    expect(marks, `down-left list and tree arrows, ${attribute || 'missing orient'}`).toEqual([expected, expected]);
  }
});
