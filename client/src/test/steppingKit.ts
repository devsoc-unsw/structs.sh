import { afterEach, beforeAll, vi } from 'vitest';
import {
  CODE_CANVAS,
  CODE_CONTAINER,
  VISUALISER_CANVAS,
  defaultSpeed,
} from '@/visualiser-src/common/constants';
import { type CanvasTarget, namedCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { DataStructure } from '@/visualiser-src/common/typedefs';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';

/** The speeds the Speed picker offers. The page passes `speed * defaultSpeed` to the controller. */
export const offeredSpeeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4, 5];

export const TREE = [50, 30, 70, 20, 40, 60, 80];
export const OPERATION = 'postorderTraversal';
export const SIXTY_FPS = 1000 / 60;

/** A step that has stopped is checked again after this long, to see that it stays put. */
const SETTLE_MS = 500;

/** Failures listed per test before the rest are summarised, so the first ones stay readable. */
const LISTED = 8;

export type ElementSnapshot = { label: string; attrs: Record<string, string> };

/** jsdom draws nothing, so svg.js gets empty boxes; fake timers are put back after each test. */
export const setUpSteppingEnvironment = () => {
  beforeAll(() => {
    (SVGElement.prototype as unknown as SVGGraphicsElement).getBBox = () =>
      ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect;
    (SVGElement.prototype as unknown as SVGGraphicsElement).getCTM = () => null;
  });
  afterEach(() => {
    vi.advanceTimersByTime(1000);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
};

/** Drives svg.js with fake time: one animation frame every `frameMs` of fake wall-clock time. */
export const useFrameClock = (frameMs: number) => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) =>
    setTimeout(() => draw(performance.now()), frameMs)
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
};

/** A stage and code panel for each of `ids`, as the crumbs page has them. */
export const mountTargets = (ids: string[]): CanvasTarget[] => {
  document.body.innerHTML = ids
    .map(
      (id) =>
        `<div id="${id}-container"><svg id="${id}-canvas"></svg></div><div id="${id}-code-container"><svg id="${id}-code-canvas"></svg></div>`
    )
    .join('');
  return ids.map((id) => namedCanvasTarget(id));
};

/** The binary search tree page with TREE drawn and OPERATION run, paused at its start. */
export const traversalPausedAtStart = (speed: number) => {
  const visualiserId = VISUALISER_CANVAS.replace(/^#/, '');
  const codeId = CODE_CANVAS.replace(/^#/, '');
  document.body.innerHTML = `<svg id="${visualiserId}"></svg><svg id="${codeId}"></svg><div id="${CODE_CONTAINER}"></div>`;
  const controller = new VisualiserController(DataStructure.BINARY_SEARCH_TREE);
  controller.loadData(TREE);
  vi.advanceTimersByTime(10_000);
  controller.setSpeed(speed * defaultSpeed);
  const error = controller.doOperation(OPERATION, () => {});
  if (error)
    throw new Error(`doOperation('${OPERATION}') on [${TREE.join(', ')}] failed: ${error}`);
  controller.pause();
  controller.seekTime(0);
  return controller;
};

/** Every element of the structure's drawing, with its attributes. */
export const snapshotDrawing = (): ElementSnapshot[] =>
  Array.from(document.querySelectorAll(`${VISUALISER_CANVAS} *`)).map((element, index) => {
    const next = element.nextElementSibling;
    const value = next?.tagName === 'text' ? (next.textContent?.trim() ?? '') : '';
    const name = /^\d+$/.test(value) ? `${element.tagName} of node ${value}` : element.tagName;
    const attrs = Object.fromEntries(Array.from(element.attributes).map((a) => [a.name, a.value]));
    return { label: `<${name}> #${index}`, attrs };
  });

/** What differs between the drawing at a step's end and the drawing after Next step, in words, or ''. */
export const describeDifferences = (
  atStepEnd: ElementSnapshot[],
  afterPress: ElementSnapshot[]
): string => {
  const differences: string[] = [];
  afterPress.forEach((element, index) => {
    const expected = atStepEnd[index];
    if (!expected) return;
    const names = new Set([...Object.keys(expected.attrs), ...Object.keys(element.attrs)]);
    names.forEach((name) => {
      if (expected.attrs[name] !== element.attrs[name]) {
        differences.push(
          `${element.label} ${name}="${element.attrs[name]}" where the step end has "${expected.attrs[name]}"`
        );
      }
    });
  });
  if (differences.length === 0) return '';
  return `the drawing has already changed in ${differences.length} attribute(s), e.g. ${differences.slice(0, 2).join('; ')}`;
};

/** Lets frames run until the press stops playing, then a little longer to see that it stays put. */
export const runUntilStopped = (
  controller: VisualiserController,
  speed: number,
  frameMs: number
) => {
  const limit = controller.duration / (speed * defaultSpeed) + 5_000;
  let waited = 0;
  while ((controller.stepping || controller.playback === 'playing') && waited < limit) {
    vi.advanceTimersByTime(frameMs);
    waited += frameMs;
  }
  const stoppedAt = controller.time;
  const stillPlaying = controller.stepping || controller.playback === 'playing';
  vi.advanceTimersByTime(SETTLE_MS);
  return { stoppedAt, stillPlaying, movedAfter: controller.time !== stoppedAt };
};

export const ms = (time: number) => `${Math.round(time * 10) / 10} ms`;

export const offset = (time: number, target: number) => {
  const by = time - target;
  return by >= 0 ? `${ms(by)} past` : `${ms(-by)} before`;
};

export const listed = (problems: string[]) =>
  problems.length > LISTED
    ? [...problems.slice(0, LISTED), `...and ${problems.length - LISTED} more`]
    : problems;

export const context = (speed: number, frameMs: number) =>
  `/visualiser/binary-search-trees [${TREE.join(', ')}], ${OPERATION} paused at the start, ${speed}× speed (controller.setSpeed(${speed * defaultSpeed})), one animation frame every ${ms(frameMs)}`;
