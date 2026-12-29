import { describe, expect, it } from 'vitest';
import { draggedTo, grabAt, shownProgress } from './scrubber';

/** A tenth written as the slider shows it: 1.1, never 1.1000000000000001. */
const isExactTenth = (value: number) => Number(value.toFixed(1)) === value;

describe('shownProgress: the value the Animation progress slider shows and steps from', () => {
  it.each([
    [0, 0],
    [100, 100],
    [0.03, 0.1],
    [99.97, 99.9],
    [1.0526, 1.1],
    [42.5, 42.5],
    [18.891352549889135, 18.9],
    [37.73835920177383, 37.7],
    [0.0070821529745042485, 0.1],
    [99.99370475291155, 99.9],
  ])('progress %s shows %s', (progress, shown) => {
    expect(shownProgress(progress), `progress ${progress}: the slider should show ${shown}`).toBe(
      shown
    );
  });

  it('sweeping 0 to 100 by 0.001: an exact tenth, at most 0.1 off, and 0 or 100 only at that very end', () => {
    const wrong: string[] = [];
    for (let thousandths = 0; thousandths <= 100_000; thousandths += 1) {
      const progress = thousandths / 1000;
      const shown = shownProgress(progress);
      const atEnd = progress === 0 || progress === 100;
      if (!isExactTenth(shown)) wrong.push(`${progress} -> ${shown} (not an exact tenth)`);
      else if (Math.abs(shown - progress) > 0.1 + 1e-9)
        wrong.push(`${progress} -> ${shown} (more than 0.1 off)`);
      else if (!atEnd && (shown === 0 || shown === 100))
        wrong.push(`${progress} -> ${shown} (an end shown short of it)`);
      else if (atEnd && shown !== progress)
        wrong.push(`${progress} -> ${shown} (the end itself not shown)`);
      if (wrong.length >= 10) break;
    }
    expect(
      wrong,
      'progress -> shown, for every progress from 0 to 100 in steps of 0.001 (first 10 wrong)'
    ).toEqual([]);
  });
});

describe('draggedTo: where a drag puts the slider, by where the thumb was grabbed', () => {
  // As measured at 1440 wide: a rail of 210px and a thumb of 22px, so its middle is at 709 for 50.
  const rail = { left: 604, width: 210 };
  const press = (clientX: number, shown: number | null) => {
    const grab = grabAt(clientX, rail, shown);
    if (grab === null) throw new Error(`a press at ${clientX} on a rail of 210px should be a grab`);
    return grab;
  };

  it.each([
    ['its right half at 50', 717.8, 50, 844, 100, '30px past the right end'],
    ['its left half at 50', 700.2, 50, 574, 0, '30px past the left end'],
    ['its right half at 50', 717.8, 50, 822.8, 100, 'until its middle is at the right end'],
    ['its right half at 50', 717.8, 50, 814, 95.8, 'until the pointer is at the right end'],
    ['its right half at 50', 717.8, 50, 675.8, 30, '42px left'],
    ['its right half at 99.9', 822.59, 99.9, 822.59, 99.9, 'nowhere, though it is past the end'],
    ['its right half at 99.9', 822.59, 99.9, 820.49, 98.9, '2.1px left, still past the end'],
    ['its left half at 0.1', 595.41, 0.1, 595.41, 0.1, 'nowhere, though it is past the start'],
    ['its middle at 100', 814, 100, 814, 100, 'nowhere'],
    ['its right half at 0', 612.8, 0, 612.8, 0, 'nowhere'],
  ])('the thumb pressed by %s (x %s, showing %s) and moved to x %s is at %s: %s', (...row) => {
    const [where, from, shown, to, wanted, how] = row;
    expect(
      draggedTo(press(from, shown), to),
      `thumb pressed by ${where}, moved ${how}: expected ${wanted}`
    ).toBe(wanted);
  });

  it('a rail with no width cannot be dragged along', () => {
    expect(
      grabAt(604, { left: 604, width: 0 }, 50),
      'a press on a rail of width 0: expected no grab'
    ).toBeNull();
  });

  it.each([
    [709, 50],
    [667, 30],
    [600, 0],
    [820, 100],
  ])('pressed on the rail and moved to x %s, the thumb comes to the pointer: %s', (to, wanted) => {
    expect(draggedTo(press(640, null), to), `rail pressed at 640, moved to ${to}`).toBe(wanted);
  });
});
