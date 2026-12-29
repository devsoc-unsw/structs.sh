import { describe, expect, it } from 'vitest';
import { homeView, type DrawnNode } from './homeView';
import type { Size, View } from './viewState';

const DESKTOP = Object.freeze({ width: 489, height: 350 });
const PHONE = Object.freeze({ width: 364, height: 638 });
const LOCK_BUTTON = { width: 50, height: 50 };
const PERCENT_LABEL = { width: 60, height: 40 };

const node = (x: number, y: number, ...names: string[]): DrawnNode => ({ x, y, names });
const row = (count: number, y = 0, from = 0): DrawnNode[] =>
  Array.from({ length: count }, (_, i) => node(from + 200 * i, y));

function unitsPerPx(pane: Size, scale: number): number {
  const width = (2 * Math.max(pane.width, 500) * 100) / scale;
  const height = (2 * Math.max(pane.height, 500) * 100) / scale;
  return Math.max(width / pane.width, height / pane.height);
}

function coveredBoxes({ x, y, names }: DrawnNode) {
  const circle = { left: x - 52, right: x + 52, top: y - 52, bottom: y + 52 };
  const labels = names.map((name, i) => {
    const half = 10 + 12 * (name.length + 1);
    return { left: x - half, right: x + half, top: y + 115 + 40 * i, bottom: y + 170 + 40 * i };
  });
  return [circle, ...labels];
}

function isCovered(nodes: readonly DrawnNode[], pane: Size, view: View): boolean {
  const units = unitsPerPx(pane, view.scale);
  const slack = 1e-6 * units;
  const right = view.center.x + (pane.width * units) / 2;
  const top = view.center.y - (pane.height * units) / 2;
  const bottom = view.center.y + (pane.height * units) / 2;
  return nodes.flatMap(coveredBoxes).some((box) => {
    const underLock =
      box.right > right - LOCK_BUTTON.width * units + slack &&
      box.top < top + LOCK_BUTTON.height * units - slack;
    const underLabel =
      box.right > right - PERCENT_LABEL.width * units + slack &&
      box.bottom > bottom - PERCENT_LABEL.height * units + slack;
    return underLock || underLabel;
  });
}

describe('homeView: staying clear of the lock button and percent label', () => {
  it('shifts a top-right node left of the lock button while staying at 100% when it still fits', () => {
    // Room is -82..1110 (1192 <= 1225.7 left of controls) x -140..860 (1000 <= 1000).
    // Default 100% places right edge at 1110 (lock starts at 967.14, y < 2.86),
    // covering (1000, 0); shifting left clears the lock while keeping 100%.
    const nodes = [node(0, 0), node(0, 350), node(0, 650, 'solo', 'extra'), node(1000, 0)];
    const home = homeView(nodes, DESKTOP);

    expect(
      isCovered(nodes, DESKTOP, home),
      `skewed 4-node drawing in 489x350 at ${JSON.stringify(home)}: no node or name should sit under a control`
    ).toBe(false);
    expect(home.scale, 'skewed 4-node drawing in 489x350: fits left of controls at 100%').toBe(100);
  });

  it('zooms out minimally when a 7-node top row needs room left of the lock button', () => {
    const nodes = [
      node(0, 0, 'list'),
      ...row(6, 0, 200),
      node(200, 350, 'other'),
      node(200, 700, 'solo', 'extra'),
    ];
    const home = homeView(nodes, DESKTOP);
    const expectedScale = (100 * (((489 - 60) * 1000) / 350)) / 1380;

    expect(
      isCovered(nodes, DESKTOP, home),
      `7-node top row + 2 lower nodes in 489x350 at ${JSON.stringify(home)}: no node or name should sit under a control`
    ).toBe(false);
    expect(
      home.scale,
      `7-node top row + 2 lower nodes in 489x350: left-of-controls fit should be ${expectedScale.toFixed(2)}%`
    ).toBeCloseTo(expectedScale, 6);
  });

  it('moves a bottom-right node name clear of the percent label, even on a float-exact boundary', () => {
    // Regression: in 489x350, left-of-controls fits at 100% with the label edge
    // mathematically flush with bottomRightPtr's right edge (990).
    const nodes = [node(0, 0), node(0, 300), node(800, 600, 'bottomRightPtr')];
    const home = homeView(nodes, DESKTOP);

    expect(
      isCovered(nodes, DESKTOP, home),
      `(0,0), (0,300), (800,600)[bottomRightPtr] in 489x350 at ${JSON.stringify(home)}: name should clear the percent label`
    ).toBe(false);
    expect(
      home.scale,
      '(0,0), (0,300), (800,600)[bottomRightPtr] in 489x350: fits left of controls at exactly 100% without float drift discarding it'
    ).toBe(100);
  });

  it('tests circles and names separately so a wide name below a top node does not trigger lock-button avoidance', () => {
    // Regression: in 640x550, lock spans x > 1090, y < -40; the circle ends at
    // x = 1052 (left of lock) and its wide name starts at y = 115 (below lock).
    const pane = { width: 640, height: 550 };
    const nodes = [node(0, 0), node(1000, 0, 'bottomRightPtr'), node(0, 900)];
    const home = homeView(nodes, pane);

    expect(
      isCovered(nodes, pane, home),
      '640x550 with wide name below top-right node: neither circle nor name touches a control'
    ).toBe(false);
    expect(
      home.scale,
      '640x550 with wide name below top-right node: should stay at 100% instead of combining name width with circle top'
    ).toBe(100);
  });

  it('picks whichever clear region (between controls vs left of controls) zooms out less when the default view collides', () => {
    // On a 364x638 phone, default 94.74% view puts (880, 0) under the lock and
    // (880, 1650) under the percent label. Between-controls gives 81.38% vs
    // left-of-controls 79.54%.
    const corners = [node(0, 0), node(880, 0), node(0, 1650), node(880, 1650)];
    const home = homeView(corners, PHONE);
    const betweenScale = (100 * (((638 - 90) * 1000) / 364)) / 1850;

    expect(
      isCovered(corners, PHONE, home),
      `four corners in 364x638 phone at ${JSON.stringify(home)}: should stay clear of both controls`
    ).toBe(false);
    expect(
      home.scale,
      `four corners in 364x638 phone: should choose between-controls (${betweenScale.toFixed(2)}%) over left-of-controls (79.54%)`
    ).toBeCloseTo(betweenScale, 6);
  });

  it('leaves the default view untouched when only spare room (not a circle or name) touches a control', () => {
    const nodes = [node(0, 0), node(1200, 0)];
    const home = homeView(nodes, DESKTOP);
    const expectedX = 1310 - (489 * 1000) / 350 / 2;

    expect(home.scale, 'two nodes (0,0) and (1200,0) in 489x350: should stay at 100%').toBe(100);
    expect(
      home.center.x,
      'two nodes (0,0) and (1200,0) in 489x350: should keep the default centre x without dodging controls'
    ).toBeCloseTo(expectedX, 6);
    expect(
      home.center.y,
      'two nodes (0,0) and (1200,0) in 489x350: should keep the default centre y without dodging controls'
    ).toBe(0);
  });

  it('accepts an exact 25% fit in a clear region, and falls back only when clearing drops below 25%', () => {
    // Exact 25% fit in 600x550: 4170x4400 fits 4320x4400 left region at exactly 25%.
    const exactPane = { width: 600, height: 550 };
    const exactNodes = [node(0, 0), node(4000, 0), node(0, 4200)];
    const exactHome = homeView(exactNodes, exactPane);
    expect(
      exactHome.scale,
      '600x550 with (0,0), (4000,0), (0,4200): fits left of controls at exact 25%'
    ).toBe(25);
    expect(
      isCovered(exactNodes, exactPane, exactHome),
      '600x550 with (0,0), (4000,0), (0,4200): top-right node should clear the lock button at exact 25%'
    ).toBe(false);

    // Too big for 25% even in the full pane: stays on default 25% view.
    const huge = [...row(30, 0, 0), ...row(30, 3800, 0), node(5800, 0), node(5800, 3800, 'corner')];
    const hugeHome = homeView(huge, DESKTOP);
    expect(hugeHome.scale, 'drawing too big even for 25%: scale stays at 25%').toBe(25);
    expect(hugeHome.center.x, 'drawing too big even for 25%: centred on room middle x').toBeCloseTo(
      2925,
      6
    );
  });
});
