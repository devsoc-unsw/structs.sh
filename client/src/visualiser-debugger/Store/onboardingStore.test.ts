// @vitest-environment jsdom
import { ACTIONS, EVENTS, STATUS, type EventData } from 'react-joyride';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handleJoyrideCallback, onboardingStore, tourTransition } from './onboardingStore';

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

type Callback = Pick<EventData, 'action' | 'index' | 'status' | 'type'>;
const show = (event: Callback) => JSON.stringify(event);

/** Puts the store at `tour`, sends joyride's `event` and returns the tour it leaves. */
function after(tour: ReturnType<typeof running> | typeof idle, event: Callback) {
  onboardingStore.setState({ tour });
  handleJoyrideCallback(event as EventData);
  return onboardingStore.getState().tour;
}

describe('handleJoyrideCallback', () => {
  beforeEach(() => onboardingStore.setState({ tour: idle }));
  afterEach(() => onboardingStore.setState({ tour: idle }));

  const stepAfter = (index: number, action: Callback['action']): Callback => ({
    type: EVENTS.STEP_AFTER,
    action,
    index,
    status: STATUS.RUNNING,
  });

  it.each([
    [0, 'the welcome step'],
    [3, 'a middle step'],
  ])(
    'the X, Escape or an overlay click (step:after + close) on step %i ends the tour',
    (index, where) => {
      const event = stepAfter(index, ACTIONS.CLOSE);
      expect(
        after(running(index), event),
        `${show(event)} on ${where} (running at ${index}): joyride sends close for the X, Escape and an ` +
          'overlay click, so the tour should end (idle), not move on and leave a beacon for the next step (B6)'
      ).toEqual(idle);
    }
  );

  it('Next moves one step on and Back one step back', () => {
    (
      [
        [ACTIONS.NEXT, running(4)],
        [ACTIONS.PREV, running(2)],
      ] as const
    ).forEach(([action, expected]) => {
      const event = stepAfter(3, action);
      expect(
        after(running(3), event),
        `${show(event)} while running at step 3 should move to ${JSON.stringify(expected)}`
      ).toEqual(expected);
    });
  });

  it('a close left over from the last tour does not end a restarted one', () => {
    // The X ended the last tour (idle); the onboarding button starts a new one.
    onboardingStore.getState().dispatch({ type: 'start' });
    // joyride keeps reporting the last action (close) until it next starts.
    [EVENTS.TOUR_START, EVENTS.STEP_BEFORE].forEach((type) => {
      const event: Callback = { type, action: ACTIONS.CLOSE, index: 0, status: STATUS.RUNNING };
      handleJoyrideCallback(event as EventData);
      expect(
        onboardingStore.getState().tour,
        `${show(event)} right after the onboarding button restarted the tour: only step:after + close ` +
          'is a dismissal, so the welcome step should stay open'
      ).toEqual(running(0));
    });
  });

  it.each([
    [STATUS.FINISHED, ACTIONS.NEXT, 17],
    [STATUS.SKIPPED, ACTIONS.SKIP, 5],
  ])('status %s ends the tour', (status, action, index) => {
    const event: Callback = { type: EVENTS.TOUR_END, action, index, status };
    expect(
      after(running(index), event),
      `${show(event)} while running at step ${index} should end the tour (idle)`
    ).toEqual(idle);
  });
});
