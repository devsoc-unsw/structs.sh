// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  FIFTEEN,
  NODE_RADIUS,
  TEXT_HALF,
  all,
  boxText,
  circleCentre,
  domOf,
  isVisible,
  lineEnds,
  lineText,
  outsideProblems,
  pointBox,
  pt,
  rectBox,
  setUpHeapEnvironment,
  show,
  textAnchor,
} from '@/test/heapScene';
import { restingBounds, stepFocus } from '../util/layout';
import { drawHeap } from './heapScene';

setUpHeapEnvironment();

const drawnBoxes = (): Record<string, DrawingBounds> => {
  const boxes: Record<string, DrawingBounds> = {};
  all('circle')
    .filter(isVisible)
    .forEach((c) => {
      boxes[`circle at ${pt(circleCentre(c))}`] = pointBox(circleCentre(c), NODE_RADIUS);
    });
  all('rect')
    .filter(isVisible)
    .forEach((r) => {
      boxes[`rect ${boxText(rectBox(r))}`] = rectBox(r);
    });
  all('text')
    .filter(isVisible)
    .forEach((t) => {
      boxes[`text "${t.textContent}" at ${pt(textAnchor(t))}`] = pointBox(textAnchor(t), TEXT_HALF);
    });
  all('line')
    .filter(isVisible)
    .forEach((l) => {
      const { from, to } = lineEnds(l);
      boxes[`edge ${lineText(l)}`] = {
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        width: Math.abs(from.x - to.x),
        height: Math.abs(from.y - to.y),
      };
    });
  return boxes;
};

const SCALES = [
  { name: 'default canvas theme (sortBarScale 1)', theme: {} },
  { name: 'light theme (sortBarScale 2.2)', theme: canvasThemes.light },
];
const KEYSETS = Array.from({ length: 15 }, (_, i) => i + 1).flatMap((n) => [
  { n, keys: Array(n).fill(99) as number[], what: `${n} keys of 99` },
  { n, keys: FIFTEEN.slice(0, n), what: `FIFTEEN.slice(0, ${n})` },
]);
const CASES = SCALES.flatMap(({ name, theme }) => KEYSETS.map((k) => ({ ...k, name, theme })));

type Scene = ReturnType<typeof drawHeap>;

const partsOfIndex = (scene: Scene, i: number, key: number) => ({
  [`node ${i} circle`]: pointBox(circleCentre(domOf(scene.nodes[i].nodeTarget)), NODE_RADIUS),
  [`node ${i} label`]: pointBox(textAnchor(domOf(scene.nodes[i].textTarget)), TEXT_HALF),
  [`bar ${i} rect (key ${key})`]: rectBox(domOf(scene.bars[i].boxTarget)),
  [`bar ${i} value number`]: pointBox(textAnchor(domOf(scene.bars[i].numberTarget)), TEXT_HALF),
  [`index label ${i}`]: pointBox(textAnchor(domOf(scene.indexLabels[i])), TEXT_HALF),
});

describe('restingBounds and stepFocus frame the drawing', () => {
  it.each(CASES)('$name: restingBounds($n) encloses drawHeap($what)', ({ theme, n, keys }) => {
    setCanvasTheme(theme);
    drawHeap(keys);
    expect(
      outsideProblems(`restingBounds(${n})`, restingBounds(n), drawnBoxes()),
      `drawHeap(${show(keys)}): visible parts outside restingBounds(${n})`
    ).toEqual([]);
    expect(
      outsideProblems(`stepFocus(${n}, [])`, stepFocus(n, []), drawnBoxes()),
      `drawHeap(${show(keys)}): visible parts outside stepFocus(${n}, []), which should be the whole drawing`
    ).toEqual([]);
  });

  it.each(CASES)(
    '$name: stepFocus($n, [i]) encloses node i, bar i, its number and index label, for drawHeap($what)',
    ({ theme, n, keys }) => {
      setCanvasTheme(theme);
      const scene = drawHeap(keys);
      keys.forEach((key, i) => {
        expect(
          outsideProblems(
            `stepFocus(${n}, [${i}])`,
            stepFocus(n, [i]),
            partsOfIndex(scene, i, key)
          ),
          `drawHeap(${show(keys)}): index ${i}'s parts outside stepFocus(${n}, [${i}])`
        ).toEqual([]);
      });
    }
  );

  it('light theme: stepFocus(15, [1, 3]) encloses both indices of drawHeap(FIFTEEN)', () => {
    setCanvasTheme(canvasThemes.light);
    const scene = drawHeap(FIFTEEN);
    const parts = { ...partsOfIndex(scene, 1, FIFTEEN[1]), ...partsOfIndex(scene, 3, FIFTEEN[3]) };
    expect(
      outsideProblems('stepFocus(15, [1, 3])', stepFocus(15, [1, 3]), parts),
      'drawHeap(FIFTEEN): parts of indices 1 and 3 outside stepFocus(15, [1, 3])'
    ).toEqual([]);
  });
});
