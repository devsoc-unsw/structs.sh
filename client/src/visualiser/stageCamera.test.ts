import { describe, expect, it } from 'vitest';
import { type CameraState, stageCameraReducer } from './stageCamera';

const box = { x: 0, y: 0, width: 200, height: 100 };
const viewport = { width: 800, height: 400 };
const alwaysFit = {
  mode: 'always' as const,
  transition: 'instant' as const,
  insetTop: 0,
  insetRight: 0,
};

const fittedAuto = (): CameraState =>
  stageCameraReducer(
    { status: 'unfitted' },
    { type: 'reset-fit', box, viewport, options: alwaysFit }
  );

describe('stageCameraReducer', () => {
  it('fits into auto and returns click-without-move drags back to auto', () => {
    const auto = fittedAuto();
    expect(auto.status, 'reset-fit should enter auto camera mode').toBe('auto');

    const started = stageCameraReducer(auto, { type: 'drag-start', x: 100, y: 100 });
    expect(started.status, 'drag-start from auto should enter dragging').toBe('dragging');

    const unmoved = stageCameraReducer(started, { type: 'drag-move', x: 100, y: 100 });
    expect(unmoved, 'zero-delta drag-move should keep state unchanged').toBe(started);

    const ended = stageCameraReducer(unmoved, { type: 'drag-end' });
    expect(ended.status, 'drag-end without movement must restore auto mode').toBe('auto');
  });

  it('transitions to manual on pointer drag movement, zoom, and pan, and ignores auto-fit while manual or dragging', () => {
    const auto = fittedAuto();
    if (auto.status !== 'auto') throw new Error('Expected auto camera');

    const started = stageCameraReducer(auto, { type: 'drag-start', x: 50, y: 50 });
    const moved = stageCameraReducer(started, { type: 'drag-move', x: 80, y: 70 });
    expect(moved, 'drag-move with delta should move coordinates and mark returnTo=manual').toEqual({
      status: 'dragging',
      returnTo: 'manual',
      x: auto.x + 30,
      y: auto.y + 20,
      scale: auto.scale,
      pointer: { x: 80, y: 70 },
    });

    const ignoredWhileDragging = stageCameraReducer(moved, {
      type: 'auto-fit',
      box: { x: 0, y: 0, width: 500, height: 200 },
      viewport,
      options: alwaysFit,
    });
    expect(ignoredWhileDragging, 'auto-fit must be ignored while dragging').toBe(moved);

    const manual = stageCameraReducer(moved, { type: 'drag-end' });
    expect(manual.status, 'drag-end after pointer move should enter manual').toBe('manual');

    const ignoredWhileManual = stageCameraReducer(manual, {
      type: 'auto-fit',
      box: { x: 0, y: 0, width: 500, height: 200 },
      viewport,
      options: alwaysFit,
    });
    expect(ignoredWhileManual, 'auto-fit must not override manual pan/zoom').toBe(manual);

    const refit = stageCameraReducer(manual, {
      type: 'manual-fit',
      box,
      viewport,
      options: { ...alwaysFit, transition: 'smooth' },
    });
    expect(refit.status, 'manual-fit should return camera from manual to auto').toBe('auto');

    const zoomed = stageCameraReducer(refit, {
      type: 'zoom-around',
      factor: 1.5,
      cx: 400,
      cy: 200,
      transition: 'smooth',
    });
    expect(zoomed.status, 'zoom-around from auto should enter manual').toBe('manual');

    const panned = stageCameraReducer(refit, { type: 'pan-by', dx: 40, dy: -20 });
    expect(panned.status, 'pan-by from auto should enter manual').toBe('manual');
  });

  it('ignores zoom, pan, and drag while unfitted, and resets back to unfitted when box is empty', () => {
    const unfitted: CameraState = { status: 'unfitted' };
    expect(
      stageCameraReducer(unfitted, {
        type: 'zoom-around',
        factor: 1.2,
        cx: 10,
        cy: 10,
        transition: 'smooth',
      }),
      'zoom-around while unfitted should be a no-op'
    ).toBe(unfitted);
    expect(
      stageCameraReducer(unfitted, { type: 'pan-by', dx: 10, dy: 10 }),
      'pan-by while unfitted should be a no-op'
    ).toBe(unfitted);
    expect(
      stageCameraReducer(unfitted, { type: 'drag-start', x: 10, y: 10 }),
      'drag-start while unfitted should be a no-op'
    ).toBe(unfitted);

    const auto = fittedAuto();
    const cleared = stageCameraReducer(auto, {
      type: 'reset-fit',
      box: null,
      viewport,
      options: alwaysFit,
    });
    expect(cleared, 'reset-fit with empty box under always mode returns to unfitted').toEqual({
      status: 'unfitted',
    });
  });

  it('preserves dragging state and pointer across zoom-around and pan-by before returning to manual', () => {
    const dragging = stageCameraReducer(fittedAuto(), { type: 'drag-start', x: 50, y: 50 });
    if (dragging.status !== 'dragging') throw new Error('Expected dragging camera');

    const zoomedWhileDragging = stageCameraReducer(dragging, {
      type: 'zoom-around',
      factor: 1.5,
      cx: 400,
      cy: 200,
      transition: 'instant',
    });
    expect(zoomedWhileDragging.status, 'zoom-around during drag must keep dragging active').toBe(
      'dragging'
    );
    if (zoomedWhileDragging.status !== 'dragging') throw new Error('Expected dragging camera');
    expect(zoomedWhileDragging.returnTo, 'zoom-around during drag marks returnTo=manual').toBe(
      'manual'
    );
    expect(zoomedWhileDragging.pointer, 'zoom-around during drag preserves pointer').toEqual({
      x: 50,
      y: 50,
    });

    const pannedWhileDragging = stageCameraReducer(zoomedWhileDragging, {
      type: 'pan-by',
      dx: 25,
      dy: -10,
    });
    expect(pannedWhileDragging.status, 'pan-by during drag must keep dragging active').toBe(
      'dragging'
    );
    if (pannedWhileDragging.status !== 'dragging') throw new Error('Expected dragging camera');
    expect(pannedWhileDragging.x, 'pan-by during drag updates x').toBe(zoomedWhileDragging.x + 25);
    expect(pannedWhileDragging.y, 'pan-by during drag updates y').toBe(zoomedWhileDragging.y - 10);
    expect(pannedWhileDragging.pointer, 'pan-by during drag preserves pointer').toEqual({
      x: 50,
      y: 50,
    });

    const continuedDrag = stageCameraReducer(pannedWhileDragging, {
      type: 'drag-move',
      x: 65,
      y: 60,
    });
    expect(continuedDrag.status, 'drag-move after mid-drag zoom/pan continues dragging').toBe(
      'dragging'
    );
    if (continuedDrag.status !== 'dragging') throw new Error('Expected dragging camera');
    expect(continuedDrag.x).toBe(pannedWhileDragging.x + 15);
    expect(continuedDrag.y).toBe(pannedWhileDragging.y + 10);

    const ended = stageCameraReducer(continuedDrag, { type: 'drag-end' });
    expect(ended.status, 'drag-end after mid-drag zoom/pan transitions to manual').toBe('manual');
  });

  it('preserves dragging and pointer on manual-fit during drag and restores auto or manual on release', () => {
    const panned = stageCameraReducer(fittedAuto(), { type: 'pan-by', dx: 60, dy: -30 });
    const dragging = stageCameraReducer(panned, { type: 'drag-start', x: 120, y: 80 });
    const refitted = stageCameraReducer(dragging, {
      type: 'manual-fit',
      box,
      viewport,
      options: { ...alwaysFit, transition: 'smooth' },
    });
    expect(refitted.status, 'manual-fit during drag must keep dragging active').toBe('dragging');
    if (refitted.status !== 'dragging') throw new Error('Expected dragging camera');
    expect(refitted.returnTo, 'manual-fit during drag sets returnTo=auto').toBe('auto');
    expect(refitted.pointer, 'manual-fit during drag preserves pointer').toEqual({ x: 120, y: 80 });

    const releaseUnmoved = stageCameraReducer(refitted, { type: 'drag-end' });
    expect(releaseUnmoved.status, 'unmoved drag-end after manual-fit returns to auto').toBe('auto');

    const movedAfterFit = stageCameraReducer(refitted, { type: 'drag-move', x: 140, y: 95 });
    expect(movedAfterFit.status, 'drag-move after manual-fit keeps dragging').toBe('dragging');
    if (movedAfterFit.status !== 'dragging') throw new Error('Expected dragging camera');
    expect(movedAfterFit.returnTo, 'drag-move after manual-fit switches returnTo=manual').toBe(
      'manual'
    );
    expect(movedAfterFit.x, 'drag-move after manual-fit shifts from fitted x').toBe(
      refitted.x + 20
    );
    expect(movedAfterFit.y, 'drag-move after manual-fit shifts from fitted y').toBe(
      refitted.y + 15
    );
  });
});
