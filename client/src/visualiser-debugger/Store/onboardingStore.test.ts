// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { tourTransition } from './onboardingStore';

const running = (stepIndex: number) => ({ status: 'running', stepIndex }) as const;
const idle = { status: 'idle' } as const;

describe('debugger tour', () => {
  it('ignores delayed navigation after a move or dismissal', () => {
    const start = tourTransition(idle, { type: 'start' });
    expect(start, 'starting the tour should show the welcome step').toEqual(running(0));
    const next = { type: 'move', from: 0, direction: 1 } as const;
    const second = tourTransition(start, next);
    expect(second, 'Next from the welcome step should advance one step').toEqual(running(1));
    expect(tourTransition(second, next), 'a duplicate Next from welcome should be ignored').toEqual(
      second
    );
    const dismissed = tourTransition(second, { type: 'end' });
    expect(dismissed, 'ending the tour should clear its position').toEqual(idle);
    expect(
      tourTransition(dismissed, { type: 'move', from: 1, direction: -1 }),
      'a delayed Back after dismissal should leave the tour closed'
    ).toEqual(idle);
  });

  it.each([
    ['openRoot', 7],
    ['openFile', 9],
    ['compile', 11],
  ] as const)('%s advances only its own prompt', (type, step) => {
    expect(
      tourTransition(idle, { type }),
      `${type} outside the tour should leave it closed`
    ).toEqual(idle);
    expect(
      tourTransition(running(step - 1), { type }),
      `${type} before its prompt should not skip instructions`
    ).toEqual(running(step - 1));
    const advanced = tourTransition(running(step), { type });
    expect(advanced, `${type} at its prompt should advance one step`).toEqual(running(step + 1));
    expect(
      tourTransition(advanced, { type }),
      `repeating ${type} should not advance again`
    ).toEqual(advanced);
  });
});
