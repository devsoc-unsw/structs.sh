import { describe, expect, it } from 'vitest';
import { lineAt, nextStepTime, type TimelineSegment } from './stepTimes';

describe('nextStepTime', () => {
  const stepTimes = [100, 250, 400];
  it.each([
    { now: 0, want: 100, why: 'before the first step time' },
    { now: 50, want: 100, why: 'part way into the first step' },
    { now: 98.5, want: 100, why: '1.5 ms before a step time' },
    {
      now: 99,
      want: 250,
      why: 'exactly 1 ms before a step time, which is not more than 1 ms after',
    },
    { now: 99.5, want: 250, why: 'within 1 ms before a step time' },
    { now: 100, want: 250, why: 'exactly at a step time' },
    { now: 100.5, want: 250, why: 'just past a step time' },
    { now: 398, want: 400, why: '2 ms before the last step time' },
    { now: 399.5, want: null, why: 'within 1 ms of the last step time' },
    { now: 400, want: null, why: 'at the last step time' },
    { now: 500, want: null, why: 'past the last step time' },
  ])('at $now ms ($why) is $want', ({ now, want, why }) => {
    expect(
      nextStepTime(stepTimes, now),
      `nextStepTime([${stepTimes.join(', ')}], ${now}), ${why}: the first step time more than 1 ms after ${now}, or null when there is none`
    ).toBe(want);
  });

  it('is null when there are no step times', () => {
    expect(nextStepTime([], 0), 'nextStepTime([], 0): no step time, so null').toBeNull();
  });
});

describe('lineAt', () => {
  const segments: TimelineSegment[] = [
    { start: 25, line: 3 },
    { start: 125, line: null },
    { start: 225, line: 7 },
    { start: 325, line: 2 },
  ];
  const shown = segments.map(({ start, line }) => `${start}: ${line}`).join(', ');
  it.each([
    { now: 0, want: null, why: 'before the first segment' },
    { now: 24.9, want: null, why: 'just before the first segment' },
    { now: 25, want: 3, why: 'at the start of the first segment' },
    { now: 100, want: 3, why: 'inside the first segment' },
    { now: 150, want: 3, why: 'in a segment with no line, which leaves the last one lit' },
    { now: 225, want: 7, why: 'at the start of a segment with a line' },
    { now: 330, want: 2, why: 'in the last segment' },
    { now: 10_000, want: 2, why: 'long after the last segment starts' },
  ])('at $now ms ($why) is line $want', ({ now, want, why }) => {
    expect(
      lineAt(segments, now),
      `lineAt([${shown}], ${now}), ${why}: the line of the last segment started by then that has one, or null`
    ).toBe(want);
  });

  it('is null with no segments, or only segments with no line', () => {
    expect(lineAt([], 50), 'lineAt([], 50): nothing to highlight').toBeNull();
    expect(
      lineAt([{ start: 0, line: null }], 50),
      'lineAt([0: null], 50): the only segment has no line'
    ).toBeNull();
  });
});
