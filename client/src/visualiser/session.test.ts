// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CODE_CANVAS, CODE_CONTAINER, VISUALISER_CANVAS } from '@/visualiser-src/common/constants';
import GraphicalDataStructureFactory from '@/visualiser-src/common/GraphicalDataStructureFactory';
import { canvasThemes } from './canvasThemes';
import { VisualiserSession } from './session';
import { findTopic } from './topics';

const resetCanvases = () => {
  const visualiserId = VISUALISER_CANVAS.replace(/^#/, '');
  const codeId = CODE_CANVAS.replace(/^#/, '');
  document.body.innerHTML = `<svg id="${visualiserId}"></svg><svg id="${codeId}"></svg><div id="${CODE_CONTAINER}"></div>`;
};

beforeAll(() => {
  (SVGElement.prototype as unknown as SVGGraphicsElement).getBBox = () =>
    ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect;
  (SVGElement.prototype as unknown as SVGGraphicsElement).getCTM = () => null;
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) =>
    setTimeout(() => draw(performance.now()), 16)
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
});

afterEach(() => {
  vi.advanceTimersByTime(1000);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('VisualiserSession explicit playback sync', () => {
  it('publishes exact progress on finish() even when already within 0.05% of the end', () => {
    resetCanvases();
    const sorting = findTopic('sorting-algorithms');
    if (!sorting) throw new Error('The sorting topic is missing.');
    const session = new VisualiserSession();
    session.attach(sorting.title, canvasThemes.light, [8, 1, 6, 3, 2, 7, 4, 5], undefined, true);
    const error = session.run('quick', []);
    expect(error, 'running quick on Sorting should succeed without error').toBe('');
    expect(
      session.getSnapshot().playback,
      'session.run() should synchronously report playing'
    ).toBe('playing');

    const { duration } = session.getSnapshot();
    const nearEndPercent = ((duration - 1.5) / duration) * 100;
    session.seekToPercent(nearEndPercent);
    expect(
      session.getSnapshot().progress,
      `seekToPercent(${nearEndPercent}) should stop below 100% before finish()`
    ).toBeLessThan(100);

    session.finish();
    expect(
      session.getSnapshot().progress,
      'finish() must publish exact progress 100 even within the 0.05% ticker deadband'
    ).toBe(100);
    expect(session.getSnapshot().playback, 'finish() must leave playback at complete').toBe(
      'complete'
    );

    session.dispose();
  });

  it('shows 100% once a run is complete, even when it stopped just short of the end', () => {
    resetCanvases();
    const sorting = findTopic('sorting-algorithms');
    if (!sorting) throw new Error('The sorting topic is missing.');
    const session = new VisualiserSession();
    session.attach(sorting.title, canvasThemes.light, [8, 1, 6, 3, 2, 7, 4, 5], undefined, true);
    expect(session.run('quick', []), 'running quick on Sorting should succeed').toBe('');

    const { duration } = session.getSnapshot();
    session.seekToPercent(((duration - 0.5) / duration) * 100);
    const { playback, progress } = session.getSnapshot();
    expect(
      { playback, progress },
      `0.5 ms before the end of a ${duration} ms run: the run counts as complete, so the slider must be at its end`
    ).toEqual({ playback: 'complete', progress: 100 });

    session.dispose();
  });

  it('preserves paused, playing, stepping, and complete positions across retheme()', () => {
    resetCanvases();
    const sorting = findTopic('sorting-algorithms');
    if (!sorting) throw new Error('The sorting topic is missing.');
    const session = new VisualiserSession();
    session.attach(sorting.title, canvasThemes.light, [8, 1, 6, 3, 2, 7, 4, 5], undefined, true);
    expect(session.run('quick', []), 'running quick should succeed without error').toBe('');

    session.seekToStep(2);
    const pausedStep = session.getSnapshot().step;
    session.retheme(canvasThemes.dark);
    expect(session.getSnapshot().playback, 'paused run should remain paused across retheme()').toBe(
      'paused'
    );
    expect(session.getSnapshot().step, 'paused step should be preserved across retheme()').toBe(
      pausedStep
    );

    session.play();
    session.retheme(canvasThemes.light);
    expect(session.getSnapshot().playback, 'playing run should keep playing across retheme()').toBe(
      'playing'
    );

    session.finish();
    session.retheme(canvasThemes.dark);
    expect(
      session.getSnapshot().playback,
      'complete run should remain complete across retheme()'
    ).toBe('complete');

    session.rewind();
    session.stepForward();
    session.retheme(canvasThemes.light);
    expect(
      session.getSnapshot().playback,
      'stepping run should still be playing right after retheme()'
    ).toBe('playing');
    vi.advanceTimersByTime(10_000);
    expect(
      session.getSnapshot().playback,
      'stepping run rebuilt by retheme() must pause after that single step rather than playing through to complete'
    ).toBe('paused');
    expect(
      session.getSnapshot().step,
      'stepping run rebuilt by retheme() should advance by only one step'
    ).toBe(1);

    session.dispose();
  });
});

const show = (value: unknown) => JSON.stringify(value);

describe('emptyVariantState() on a visualiser that keeps no variant (Linked Lists)', () => {
  it('returns undefined by default, and session.clear() / session.generate() still work', () => {
    resetCanvases();
    const list = GraphicalDataStructureFactory.create('Linked Lists');
    expect(
      list.emptyVariantState(),
      'Linked Lists emptyVariantState(): the default keeps no variant, so it returns undefined'
    ).toBe(undefined);

    const session = new VisualiserSession();
    session.attach('Linked Lists', canvasThemes.light, [4, 8, 15], undefined, true);
    session.clear();
    expect(session.data, 'Linked Lists [4, 8, 15], then session.clear(): data').toEqual([]);
    session.generate();
    expect(
      session.data.length,
      `Linked Lists, cleared, then session.generate(): want random values, got ${show(session.data)}`
    ).toBeGreaterThan(0);
    session.dispose();
  });
});
