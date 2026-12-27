// mouseEvents.ts (3a.7e): what a mouse action does to the drawings on /crumbs,
// from where it lands alone. A drag that starts on a stage pans that drawing
// by the pointer's (dx, dy), and says whether it ends off that stage (on the
// page's margin or on the other stage); one that does not move is a click on
// the drawing; one that starts off every stage but ends on one moves nothing
// there (deadDrag). A wheel on a stage zooms that drawing about the pointer,
// at the point within the stage, by -distance up and +distance down; off every
// stage it zooms nothing (deadWheel). Anything that starts on a covering box
// (the open Speed menu) is no drawing's, and a page with no stages has none.
// Stages and boxes are written out by hand on a 1280x800 page; points are
// chosen well inside or well outside, never on an edge. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const { mouseActionOf } = await import('./mouseEvents.ts');

const rect = (x, y, width, height) => ({ x, y, width, height });
const pt = (x, y) => ({ x, y });
/** Stage 0 spans x 100..700, y 200..500; stage 1 x 100..700, y 540..740. */
const STAGE0 = rect(100, 200, 600, 300);
const STAGE1 = rect(100, 540, 600, 200);
const ONE = [STAGE0];
const TWO = [STAGE0, STAGE1];
/** The open Speed menu, over stage 0's top right corner: x 560..720, y 180..300. */
const MENU = rect(560, 180, 160, 120);
const NONE = [];

const drag = (from, to) => ({ MouseDrag: { from, to, steps: 3, delayMillis: 10 } });
const up = (origin, distance = 100) => ({ ScrollUp: { origin, distance } });
const down = (origin, distance = 100) => ({ ScrollDown: { origin, distance } });
const click = (point) => ({ Click: { fingerprint: {}, point } });

/** mouseActionOf on frozen inputs deep-equals `wanted`. */
function expectMouse(action, stages, covered, wanted, why) {
  const args = [action, stages, covered].map(deepFreeze);
  const got = mouseActionOf(...args);
  assert.deepEqual(got, wanted, `mouseActionOf(${args.map(show).join(', ')}) should be ${show(wanted)} because ${why}; got ${show(got)}`);
}

describe('mouseActionOf: no mouse action', () => {
  const cases = [
    [null, 'no action was taken'],
    ['Wait', 'waiting does nothing to a drawing'],
    ['Reload', 'a reload is no mouse action'],
    [{ PressKey: { code: 87 } }, 'a key is the keys spec’s (3a.7c), not the mouse’s'],
  ];
  for (const [action, why] of cases) {
    it(show(action), () => {
      expectMouse(action, ONE, NONE, null, why);
      expectMouse(action, TWO, [MENU], null, why);
    });
  }
});

describe('mouseActionOf: a drag', () => {
  it('on stage 0 and ending there pans drawing 0 by (dx, dy)', () => {
    expectMouse(drag(pt(300, 300), pt(360, 265)), ONE, NONE, { kind: 'drag', drawing: 0, dx: 60, dy: -35, outsideEnd: false, ontoOther: false }, 'it starts and ends on stage 0');
    expectMouse(drag(pt(400, 400), pt(150, 420)), TWO, [MENU], { kind: 'drag', drawing: 0, dx: -250, dy: 20, outsideEnd: false, ontoOther: false }, 'the menu covers neither end');
  });
  it('from stage 0 onto the margin: it pans drawing 0 and ends outside', () => {
    expectMouse(drag(pt(300, 300), pt(900, 120)), ONE, NONE, { kind: 'drag', drawing: 0, dx: 600, dy: -180, outsideEnd: true, ontoOther: false }, 'the pointer is captured: the drag goes on off the stage');
    expectMouse(drag(pt(300, 450), pt(300, 520)), TWO, NONE, { kind: 'drag', drawing: 0, dx: 0, dy: 70, outsideEnd: true, ontoOther: false }, 'the gap between the stages is no stage');
  });
  it('from stage 0 onto stage 1: it pans drawing 0 alone', () => {
    expectMouse(drag(pt(300, 300), pt(350, 600)), TWO, NONE, { kind: 'drag', drawing: 0, dx: 50, dy: 300, outsideEnd: true, ontoOther: true }, 'the drawing it started on keeps the pointer');
  });
  it('on stage 1 pans drawing 1', () => {
    expectMouse(drag(pt(300, 600), pt(250, 700)), TWO, NONE, { kind: 'drag', drawing: 1, dx: -50, dy: 100, outsideEnd: false, ontoOther: false }, 'it starts and ends on stage 1');
    expectMouse(drag(pt(300, 600), pt(300, 300)), TWO, NONE, { kind: 'drag', drawing: 1, dx: 0, dy: -300, outsideEnd: true, ontoOther: true }, 'it ends on stage 0');
  });
  it('that does not move is a click on the drawing', () => {
    expectMouse(drag(pt(300, 300), pt(300, 300)), ONE, NONE, { kind: 'clickDrawing', drawing: 0 }, 'dx and dy are 0');
    expectMouse(drag(pt(300, 600), pt(300, 600)), TWO, [MENU], { kind: 'clickDrawing', drawing: 1 }, 'on stage 1');
  });
  it('that starts on the open Speed menu is no drawing’s', () => {
    expectMouse(drag(pt(600, 250), pt(300, 300)), ONE, [MENU], null, 'the menu is over stage 0 where the drag starts');
    expectMouse(drag(pt(600, 250), pt(600, 250)), TWO, [MENU], null, 'nor a click there');
  });
  it('that starts off every stage and ends on one moves nothing', () => {
    expectMouse(drag(pt(900, 100), pt(300, 300)), ONE, NONE, { kind: 'deadDrag', drawing: 0 }, 'a drag must start on the drawing');
    expectMouse(drag(pt(300, 520), pt(300, 600)), TWO, NONE, { kind: 'deadDrag', drawing: 1 }, 'from the gap onto stage 1');
  });
  it('that starts and ends off every stage is none of the drawings’', () => {
    expectMouse(drag(pt(900, 100), pt(1000, 700)), ONE, NONE, null, 'it touches no stage at either end');
    expectMouse(drag(pt(50, 50), pt(60, 60)), TWO, [MENU], null, 'on the page’s margin');
  });
  it('on a page with no stages is none', () => {
    expectMouse(drag(pt(300, 300), pt(360, 265)), NONE, NONE, null, 'there is no drawing');
  });
});

describe('mouseActionOf: a wheel', () => {
  it('up on stage 0 zooms drawing 0 in by -distance about the point within the stage', () => {
    expectMouse(up(pt(359, 377), 120), ONE, NONE, { kind: 'wheel', drawing: 0, deltaY: -120, point: pt(259, 177) }, 'the point is (359 - 100, 377 - 200)');
    expectMouse(up(pt(150.5, 210.25)), TWO, [MENU], { kind: 'wheel', drawing: 0, deltaY: -100, point: pt(50.5, 10.25) }, 'away from the menu');
  });
  it('down on stage 1 zooms drawing 1 out by +distance', () => {
    expectMouse(down(pt(409, 607), 200), TWO, NONE, { kind: 'wheel', drawing: 1, deltaY: 200, point: pt(309, 67) }, 'the point is (409 - 100, 607 - 540)');
  });
  it('on the open Speed menu is no drawing’s', () => {
    expectMouse(up(pt(600, 250)), ONE, [MENU], null, 'the menu takes the wheel over stage 0');
    expectMouse(down(pt(600, 250)), TWO, [MENU], null, 'up or down');
  });
  it('off every stage zooms nothing', () => {
    expectMouse(up(pt(900, 100)), ONE, NONE, { kind: 'deadWheel', deltaY: -100 }, 'the margin is no drawing');
    expectMouse(down(pt(300, 520)), TWO, NONE, { kind: 'deadWheel', deltaY: 100 }, 'the gap between the stages is none');
  });
  it('on a page with no stages is none', () => {
    expectMouse(up(pt(300, 300)), NONE, NONE, null, 'not on a game with drawings');
    expectMouse(down(pt(300, 300)), NONE, NONE, null, 'up or down');
  });
});

describe('mouseActionOf: a click', () => {
  it('on a stage is a click on its drawing', () => {
    expectMouse(click(pt(300, 300)), ONE, NONE, { kind: 'clickDrawing', drawing: 0 }, 'it lands on stage 0');
    expectMouse(click(pt(300, 300)), TWO, [MENU], { kind: 'clickDrawing', drawing: 0 }, 'away from the menu');
    expectMouse(click(pt(300, 700)), TWO, [MENU], { kind: 'clickDrawing', drawing: 1 }, 'it lands on stage 1');
  });
  it('on the open Speed menu is no drawing’s', () => {
    expectMouse(click(pt(600, 250)), ONE, [MENU], null, 'the menu is over stage 0 there');
  });
  it('off every stage is none', () => {
    expectMouse(click(pt(900, 100)), ONE, NONE, null, 'it lands on the margin');
    expectMouse(click(pt(300, 520)), TWO, NONE, null, 'it lands between the stages');
  });
});
