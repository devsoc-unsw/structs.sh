// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import AnimationProducer, { type DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { fitView } from '@/visualiser/stageBounds';
import { formatArray, freshElements } from '@/test/sortingParity';
import { stubSvgLayout } from '@/test/svgLayout';
import { bubbleSort } from '../algorithms/bubble';
import { insertionSort } from '../algorithms/insertion';
import { mergeSort } from '../algorithms/merge';
import { quickSort } from '../algorithms/quick';
import { selectionSort } from '../algorithms/selection';
import type GraphicalSortsElement from '../data-structure/GraphicalSortsElement';
import { boxWidth, textCy } from '../util/constants';
import { getBarHeight, getX, getY } from '../util/helpers';
import SortsAnimationProducer from './SortsAnimationProducer';

stubSvgLayout();

beforeEach(() => {
  freshElements([]);
});

afterEach(() => {
  setCanvasTheme();
});

const MERGE_ROW_GAP = 42;
const PHONE_STAGE = { width: 362, height: 354 };
const PHONE_FIT_OPTIONS = {
  mode: 'always',
  transition: 'instant',
  insetTop: 56,
  insetRight: 58,
} as const;

type Rect = { left: number; right: number; top: number; bottom: number };

const buildController = (producer: AnimationProducer) => {
  const controller = new VisualiserController();
  controller.constructTimeline(producer, () => {});
  controller.pause();
  return controller;
};

const runSort = (
  sortFn: (elements: GraphicalSortsElement[]) => AnimationProducer,
  values: number[]
) => {
  const producer = sortFn(freshElements(values));
  return { producer, controller: buildController(producer) };
};

const mergeRequired = (values: number[]) => {
  const maxBar = Math.max(0, ...values.map(getBarHeight));
  const drop = Math.ceil(maxBar + MERGE_ROW_GAP);
  return {
    drop,
    rect: {
      left: getX(0),
      right: getX(values.length - 1) + boxWidth,
      top: textCy - 10 - maxBar,
      bottom: textCy + drop + 10,
    },
  };
};

const quickRequired = (values: number[]): Rect => {
  const maxBar = Math.max(0, ...values.map(getBarHeight));
  return {
    left: getX(-1) + boxWidth / 2 - 5,
    right: getX(values.length) + boxWidth / 2 + 5,
    top: textCy - 10 - maxBar,
    bottom: textCy + 30,
  };
};

const assertBoundsContain = (b: DrawingBounds, req: Rect, ctx: string) => {
  const r = b.x + b.width;
  const bot = b.y + b.height;
  expect(b.x, `${ctx}: x ${b.x} <= ${req.left}`).toBeLessThanOrEqual(req.left);
  expect(r, `${ctx}: right ${r} >= ${req.right}`).toBeGreaterThanOrEqual(req.right);
  expect(b.y, `${ctx}: y ${b.y} <= ${req.top}`).toBeLessThanOrEqual(req.top);
  expect(bot, `${ctx}: bottom ${bot} >= ${req.bottom}`).toBeGreaterThanOrEqual(req.bottom);
};

const assertEnvelopeAcrossTimeline = (
  producer: AnimationProducer,
  controller: VisualiserController,
  expected: DrawingBounds,
  ctx: string
) => {
  const want = JSON.stringify(expected);
  expect(producer.allRunners.length, `${ctx}: expected non-empty allRunners`).toBeGreaterThan(0);
  producer.allRunners.forEach((runner, idx) => {
    expect(runner.bounds, `${ctx}: allRunners[${idx}].bounds === ${want}`).toEqual(expected);
  });
  controller.stepTimes.forEach((t) => {
    expect(controller.boundsAt(t), `${ctx}: boundsAt(${t}) === ${want}`).toEqual(expected);
  });
  controller.seekTime(controller.duration);
  controller.seekTime(0);
  expect(controller.boundsAt(0), `${ctx}: boundsAt(0) after rewind === ${want}`).toEqual(expected);
  const firstStep = controller.stepTimes[0];
  expect(
    controller.boundsAt(firstStep),
    `${ctx}: boundsAt(${firstStep}) after rewind === ${want}`
  ).toEqual(expected);
};

const assertRectInViewport = (
  view: { x: number; y: number; scale: number },
  rect: Rect,
  ctx: string
) => {
  const sx1 = view.x + rect.left * view.scale;
  const sx2 = view.x + rect.right * view.scale;
  const sy1 = view.y + rect.top * view.scale;
  const sy2 = view.y + rect.bottom * view.scale;
  const maxRight = PHONE_STAGE.width - PHONE_FIT_OPTIONS.insetRight;
  expect(sx1, `${ctx}: screenLeft ${sx1} >= 0`).toBeGreaterThanOrEqual(0);
  expect(sx2, `${ctx}: screenRight ${sx2} <= ${maxRight}`).toBeLessThanOrEqual(maxRight);
  expect(sy1, `${ctx}: screenTop ${sy1} >= ${PHONE_FIT_OPTIONS.insetTop}`).toBeGreaterThanOrEqual(
    PHONE_FIT_OPTIONS.insetTop
  );
  expect(sy2, `${ctx}: screenBottom ${sy2} <= ${PHONE_STAGE.height}`).toBeLessThanOrEqual(
    PHONE_STAGE.height
  );
};

describe('SortsAnimationProducer target bounds', () => {
  it('exposes setTargetBounds to stamp stepBounds on runners and clear back to null', () => {
    const [element] = freshElements([10]);
    const producer = new SortsAnimationProducer();

    const envelope: DrawingBounds = { x: 10, y: 20, width: 300, height: 240 };
    producer.setTargetBounds(envelope);
    producer.highlightItem(element, canvasTheme.accent);
    producer.finishSequence();

    producer.setTargetBounds(null);
    producer.highlightItem(element, canvasTheme.ink);
    producer.finishSequence();

    expect(producer.allRunners[0]?.bounds, 'step 0 after setTargetBounds(envelope)').toEqual(
      envelope
    );
    expect(producer.allRunners[1]?.bounds, 'step 1 after setTargetBounds(null)').toBeNull();

    const controller = buildController(producer);
    expect(controller.boundsAt(0), 'boundsAt(0) after setTargetBounds(envelope)').toEqual(envelope);
    expect(
      controller.boundsAt(controller.duration),
      `boundsAt(${controller.duration}) after setTargetBounds(null)`
    ).toBeNull();
  });

  it('defaults to null bounds when setTargetBounds is not called', () => {
    const [element] = freshElements([10]);
    const producer = new SortsAnimationProducer();
    producer.highlightItem(element, canvasTheme.accent);
    producer.finishSequence();
    expect(buildController(producer).boundsAt(0), 'default boundsAt(0) must be null').toBeNull();
  });
});

describe('mergeSort step bounds', () => {
  it('sets a run envelope covering all bars and row-2 drops across every step for length >= 2', () => {
    [
      [40, 5],
      [8, 1, 6, 3, 2, 7, 4, 5],
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    ].forEach((values) => {
      const label = `mergeSort(${formatArray(values)})`;
      const { producer, controller } = runSort(mergeSort, values);
      const bounds = controller.boundsAt(0);
      expect(bounds, `${label}: expected non-null boundsAt(0) ahead of moveDown`).not.toBeNull();
      assertBoundsContain(bounds!, mergeRequired(values).rect, label);
      assertEnvelopeAcrossTimeline(producer, controller, bounds!, label);
    });
  });

  it('produces 0 steps and null bounds for empty and single-element arrays', () => {
    [[], [42]].forEach((values) => {
      const label = `mergeSort(${formatArray(values)})`;
      const { producer, controller } = runSort(mergeSort, values);
      expect(producer.allRunners.length, `${label}: expected 0 steps`).toBe(0);
      expect(controller.boundsAt(0), `${label}: expected boundsAt(0) to be null`).toBeNull();
    });
  });
});

describe('quickSort step bounds', () => {
  it('sets a run envelope covering -1..len pointers and bar tops across every step for length >= 2', () => {
    [
      [1, 2],
      [2, 1],
      [8, 1, 6, 3, 2, 7, 4, 5],
      [50, 10, 30, 20, 40],
    ].forEach((values) => {
      const label = `quickSort(${formatArray(values)})`;
      const { producer, controller } = runSort(quickSort, values);
      const bounds = controller.boundsAt(0);
      expect(bounds, `${label}: expected non-null boundsAt(0) ahead of pointers`).not.toBeNull();
      assertBoundsContain(bounds!, quickRequired(values), label);
      assertEnvelopeAcrossTimeline(producer, controller, bounds!, label);
    });
  });

  it('keeps bounds null for single-element [42] where pointers never become visible', () => {
    const { controller } = runSort(quickSort, [42]);
    expect(controller.boundsAt(0), 'quickSort([42]): boundsAt(0) must be null').toBeNull();
    controller.stepTimes.forEach((t) => {
      expect(controller.boundsAt(t), `quickSort([42]): boundsAt(${t}) must be null`).toBeNull();
    });
  });
});

describe('unaffected sorting algorithms', () => {
  it('keeps bubbleSort, insertionSort, and selectionSort bounds null', () => {
    const values = [8, 1, 6, 3, 2, 7, 4, 5];
    const sorts: Array<[string, (elements: GraphicalSortsElement[]) => AnimationProducer]> = [
      ['bubbleSort', bubbleSort],
      ['insertionSort', insertionSort],
      ['selectionSort', selectionSort],
    ];
    sorts.forEach(([name, sortFn]) => {
      const label = `${name}(${formatArray(values)})`;
      const { producer, controller } = runSort(sortFn, values);
      expect(producer.allRunners.length, `${label}: expected non-empty timeline`).toBeGreaterThan(
        0
      );
      expect(controller.boundsAt(0), `${label}: boundsAt(0) must be null`).toBeNull();
      controller.stepTimes.forEach((t) => {
        expect(controller.boundsAt(t), `${label}: boundsAt(${t}) must be null`).toBeNull();
      });
    });
  });
});

describe('fitView containment on 362x354 phone stage (light theme)', () => {
  const cases = [
    [99, 0],
    [8, 1, 6, 3, 2, 7, 4, 5],
    [99, 10, 80, 20, 70, 30, 60],
  ];

  beforeEach(() => {
    setCanvasTheme(canvasThemes.light);
  });

  it('fits every Merge sort row-1 and dropped row-2 bar and label inside stage clearances', () => {
    cases.forEach((values) => {
      const label = `mergeSort(${formatArray(values)})`;
      const bounds = runSort(mergeSort, values).controller.boundsAt(0);
      expect(bounds, `${label}: expected non-null boundsAt(0) for fitView`).not.toBeNull();
      const view = fitView({ status: 'unfitted' }, bounds!, PHONE_STAGE, PHONE_FIT_OPTIONS);
      expect(view.status, `${label}: expected fitView status 'fitted'`).toBe('fitted');
      if (view.status !== 'fitted') return;
      const { drop } = mergeRequired(values);
      values.forEach((v, idx) => {
        const left = getX(idx);
        const right = left + boxWidth;
        assertRectInViewport(
          view,
          { left, right, top: getY(v), bottom: textCy + 10 },
          `${label} row-1 bar[${idx}]=${v}`
        );
        assertRectInViewport(
          view,
          { left, right, top: getY(v) + drop, bottom: textCy + drop + 10 },
          `${label} row-2 dropped bar+label[${idx}]=${v}`
        );
      });
    });
  });

  it('fits every Quick sort bar and both -1 and len pointers inside stage clearances', () => {
    cases.forEach((values) => {
      const label = `quickSort(${formatArray(values)})`;
      const bounds = runSort(quickSort, values).controller.boundsAt(0);
      expect(bounds, `${label}: expected non-null boundsAt(0) for fitView`).not.toBeNull();
      const view = fitView({ status: 'unfitted' }, bounds!, PHONE_STAGE, PHONE_FIT_OPTIONS);
      expect(view.status, `${label}: expected fitView status 'fitted'`).toBe('fitted');
      if (view.status !== 'fitted') return;
      values.forEach((v, idx) => {
        assertRectInViewport(
          view,
          { left: getX(idx), right: getX(idx) + boxWidth, top: getY(v), bottom: textCy + 10 },
          `${label} bar[${idx}]=${v}`
        );
      });
      [-1, values.length].forEach((idx) => {
        assertRectInViewport(
          view,
          {
            left: getX(idx) + boxWidth / 2 - 5,
            right: getX(idx) + boxWidth / 2 + 5,
            top: textCy + 15,
            bottom: textCy + 30,
          },
          `${label} pointer at index ${idx}`
        );
      });
    });
  });
});
