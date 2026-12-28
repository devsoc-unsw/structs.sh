import { dragDrawing, unlockDrawing } from '../support/debugger-pan';
import { expect, test } from '../support/test';

test.describe('debugger drawing pan', () => {
  test.beforeEach(async ({ debuggerPage }) => {
    await debuggerPage.openProgram('linked_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(19);
    // Include the automatic centring glide in the stability check before unlocking (B46).
    expect(await debuggerPage.settledPointerLabels(1500), 'linked_list.c line 19 should show list pointing at 2')
      .toEqual([{ name: 'list', node: '2' }]);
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
      expect(pan * Math.sign(distance), `${context} should move the drawing in the drag direction`).toBeGreaterThan(10);
      for (const { name, dx, dy } of movement) {
        expect(Math.hypot(dx - pan, dy), `${context} should move ${name} horizontally by ${pan}px too`).toBeLessThan(1);
      }
      expect(selected, `${context} should leave no text selected`).toBe('');
    }
  });

  test('panning from beside list across the label leaves no selection to intercept another pan', async ({ debuggerPage }) => {
    await unlockDrawing(debuggerPage);
    const first = await dragDrawing(debuggerPage, 'background', 90);
    expect(first.pan, 'dragging right across list should pan right').toBeGreaterThan(10);
    expect(first.selected, 'panning across list should leave no selected text').toBe('');
    const second = await dragDrawing(debuggerPage, 'background', -90);
    expect(second.pan, 'a second drag beside list should still pan left').toBeLessThan(-10);
    expect(second.selected, 'panning back beside list should leave no selected text').toBe('');
  });
});
