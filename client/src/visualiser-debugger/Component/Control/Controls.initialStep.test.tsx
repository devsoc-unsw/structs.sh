// @vitest-environment jsdom
import '@/test/setup';
import { DebuggerAnsweringStepsOnCue } from '@/test/DebuggerAnsweringStepsOnCue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useDebuggerStore } from '@/Services/debugger/debuggerStore';
import { useCompilerStatusStore } from '@/Services/debugger/compilerStatusStore';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import { useToastStateStore } from '@/visualiser-debugger/Store/toastStateStore';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';
import { onboardingStore } from '@/visualiser-debugger/Store/onboardingStore';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import Controls from './Controls';

// B11: a fresh session shows step 0 as soon as it arrives, so the slider never sits on 0
// while no step is shown, and the first step is never skipped.

const BUFFER = 30;

const storesControlsTouches = [
  useFrontendStateStore,
  useGlobalStore,
  useToastStateStore,
  useCompilerStatusStore,
  useDebuggerStore,
  useUserFsStateStore,
  onboardingStore,
] as { getState(): object; setState(state: object, replace: true): void }[];
const initialStoreStates = storesControlsTouches.map((store) => store.getState());

let fake: DebuggerAnsweringStepsOnCue;
let toastsShown: string[];
let stopRecordingToasts: () => void;

beforeEach(() => {
  fake = new DebuggerAnsweringStepsOnCue();
  useDebuggerStore.setState({ activeDebugger: fake });
  toastsShown = [];
  stopRecordingToasts = useToastStateStore.subscribe((state, previous) => {
    const message = state.currentToastMessage;
    if (message && message !== previous.currentToastMessage) toastsShown.push(`${message.content}`);
  });
});

afterEach(() => {
  stopRecordingToasts();
  storesControlsTouches.forEach((store, i) => store.setState(initialStoreStates[i], true));
});

const programStateOnLine = (lineNumber: number): ProgramState => ({
  location: { fileName: 'main.c', lineText: '', lineNumber, function: 'main' },
  variables: {},
  heap: {},
});

const timeline = () => useFrontendStateStore.getState();
const timelinePosition = () =>
  `state ${timeline().currentIndex} of ${timeline().states.length} fetched`;
const at = (index: number, fetched: number) => `state ${index} of ${fetched} fetched`;

const buttonAroundIcon = (testId: string) => {
  const button = screen.getByTestId(testId).closest('button');
  if (!button) throw new Error(`no button around the ${testId} icon`);
  return button;
};
const stepForwardButton = () => buttonAroundIcon('RedoIcon');
const stepBackButton = () => buttonAroundIcon('UndoIcon');
const playButton = () => {
  const inside = screen.queryByTestId('PlayArrowIcon') ?? screen.queryByRole('progressbar');
  const button = inside?.closest('button');
  if (!button) throw new Error('found neither the PlayArrow icon nor the spinner inside a button');
  return button;
};
const stepButtonsDisabled = () => ({
  back: stepBackButton().disabled,
  forward: stepForwardButton().disabled,
});
const slider = () => screen.getByRole('slider');
const sliderShows = () => ({
  valueNow: slider().getAttribute('aria-valuenow'),
  max: slider().getAttribute('max'),
});

const renderFreshSession = () => {
  render(<Controls showConsole={vi.fn()} />);
  act(() => {
    if (!fake.events) throw new Error('test setup: Controls never gave the debugger its events');
    fake.events.sessionStarted();
  });
  toastsShown.length = 0;
};

const renderInSessionAt = (index: number, fetched: number) => {
  renderFreshSession();
  act(() => {
    for (let i = 0; i < fetched; i++) fake.emitState();
    useFrontendStateStore.getState().jumpToState(index);
  });
};

const click = (button: HTMLElement) =>
  act(() => {
    fireEvent.click(button);
  });

const flushPromisesAndEffects = () => act(async () => {});

const waitThenAnswerStep = async (withState: boolean, which: string) => {
  await waitFor(() => {
    if (fake.unansweredSteps === 0) {
      throw new Error(
        `${which}: expected a step request waiting for an answer, but none is (step() called ${fake.stepCalls} times)`
      );
    }
  });
  await act(async () => {
    fake.answerOldestStep(withState);
  });
};

const answerBufferSteps = async (from: number, to: number, withState = true) => {
  for (let i = from; i < to; i++) {
    // eslint-disable-next-line no-await-in-loop
    await waitThenAnswerStep(withState, `buffer step ${i + 1} of ${BUFFER}`);
  }
};

describe('timeline store: the first step is shown as soon as it arrives', () => {
  test('with no steps the index is -1, and resetTimeline returns to that', () => {
    expect(timelinePosition(), 'fresh store: the view').toBe(at(-1, 0));
    act(() => timeline().pushOrReplaceLatestStep(programStateOnLine(1), undefined));
    act(() => timeline().resetTimeline());
    expect(timelinePosition(), 'one step pushed, then resetTimeline: the view').toBe(at(-1, 0));
  });

  test('pushing the first step moves the index from -1 to 0 in the same update', () => {
    const seen: string[] = [];
    const stop = useFrontendStateStore.subscribe((state) =>
      seen.push(at(state.currentIndex, state.states.length))
    );
    act(() => timeline().pushOrReplaceLatestStep(programStateOnLine(1), undefined));
    stop();
    expect(timelinePosition(), 'fresh store (index -1), first step pushed: the view').toBe(
      at(0, 1)
    );
    expect(seen, 'fresh store, first step pushed: every update the store published').toEqual([
      at(0, 1),
    ]);
  });

  test('pushing later steps leaves the index where it is', () => {
    act(() => {
      timeline().pushOrReplaceLatestStep(programStateOnLine(1), undefined);
      timeline().pushOrReplaceLatestStep(programStateOnLine(2), undefined);
      timeline().pushOrReplaceLatestStep(programStateOnLine(3), undefined);
    });
    expect(timelinePosition(), 'fresh store, 3 steps pushed: the view stays on step 0').toBe(
      at(0, 3)
    );
    act(() => {
      timeline().jumpToState(1);
      timeline().pushOrReplaceLatestStep(programStateOnLine(4), undefined);
    });
    expect(timelinePosition(), 'at step 1 of 3, a 4th step pushed: the view').toBe(at(1, 4));
  });
});

describe('Play on a fresh session (no steps yet)', () => {
  test('shows step 0 as soon as it arrives; step forward waits for a 2nd step', async () => {
    renderFreshSession();
    await click(playButton());
    await flushPromisesAndEffects();
    const where = 'fresh session, clicked Play';
    expect(timelinePosition(), `${where}, no step answered: the view`).toBe(at(-1, 0));
    expect(fake.stepCalls, `${where}: step() calls so far`).toBe(1);

    await answerBufferSteps(0, 1);
    const first = `${where}, first buffer step answered`;
    expect(timelinePosition(), `${first}: the view shows step 0`).toBe(at(0, 1));
    expect(sliderShows(), `${first}: the slider`).toEqual({ valueNow: '0', max: '0' });
    expect(
      stepButtonsDisabled(),
      `${first}: disabled? (back at step 0; forward at the latest state while buffering)`
    ).toEqual({ back: true, forward: true });

    await answerBufferSteps(1, 2);
    const second = `${where}, 2 buffer steps answered`;
    expect(timelinePosition(), `${second}: the view stays on step 0`).toBe(at(0, 2));
    expect(stepButtonsDisabled(), `${second}: disabled?`).toEqual({ back: true, forward: false });
  });

  test('after the whole buffer the view is on step 0 of 30, and the slider and buttons agree', async () => {
    renderFreshSession();
    await click(playButton());
    await answerBufferSteps(0, BUFFER);
    await flushPromisesAndEffects();
    const where = 'fresh session, Play, 30 buffer steps answered';
    expect(timelinePosition(), `${where}: the view`).toBe(at(0, BUFFER));
    expect(sliderShows(), `${where}: the slider`).toEqual({ valueNow: '0', max: '29' });
    expect(stepButtonsDisabled(), `${where}: disabled?`).toEqual({ back: true, forward: false });
    expect(toastsShown, `${where}: toasts`).toEqual(['Buffer started.', 'Buffer completed.']);
  });

  test('ArrowRight on the slider after the buffer moves to step 1, not past it', async () => {
    renderFreshSession();
    await click(playButton());
    await answerBufferSteps(0, BUFFER);
    await flushPromisesAndEffects();
    const where = 'fresh session, Play, 30 buffer steps answered';
    expect(timelinePosition(), `${where}: the view before ArrowRight`).toBe(at(0, BUFFER));
    act(() => {
      slider().focus();
      fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    });
    expect(timelinePosition(), `${where}, ArrowRight on the slider: the view`).toBe(at(1, BUFFER));
    expect(sliderShows().valueNow, `${where}, ArrowRight: aria-valuenow`).toBe('1');
  });

  test('Step forward after the buffer moves to step 1 without asking the debugger', async () => {
    renderFreshSession();
    await click(playButton());
    await answerBufferSteps(0, BUFFER);
    await flushPromisesAndEffects();
    expect(timelinePosition(), 'fresh session, Play, 30 steps answered: the view').toBe(
      at(0, BUFFER)
    );
    const callsBefore = fake.stepCalls;
    await click(stepForwardButton());
    await flushPromisesAndEffects();
    const where = 'fresh session, Play, 30 steps answered, clicked Step forward';
    expect(timelinePosition(), `${where}: the view`).toBe(at(1, BUFFER));
    expect(fake.stepCalls - callsBefore, `${where}: extra step() calls`).toBe(0);
  });

  test('Play again on step 0 of 30 says "Buffer completed." and fetches nothing', async () => {
    renderFreshSession();
    await click(playButton());
    await answerBufferSteps(0, BUFFER);
    await flushPromisesAndEffects();
    const where = 'fresh session, Play, 30 steps answered';
    expect(timelinePosition(), `${where}: the view before Play again`).toBe(at(0, BUFFER));
    toastsShown.length = 0;
    const callsBefore = fake.stepCalls;
    await click(playButton());
    await flushPromisesAndEffects();
    expect(toastsShown, `${where}, Play again (30 ahead of step 0): toasts`).toEqual([
      'Buffer completed.',
    ]);
    expect(fake.stepCalls - callsBefore, `${where}, Play again: extra step() calls`).toBe(0);
  });

  test('when the debugger answers with no states the view stays at -1 and the slider max at -1', async () => {
    renderFreshSession();
    await click(playButton());
    await answerBufferSteps(0, BUFFER, false);
    await flushPromisesAndEffects();
    const where = 'fresh session, Play, 30 buffer steps answered with no state';
    expect(timelinePosition(), `${where}: the view`).toBe(at(-1, 0));
    expect(sliderShows().max, `${where}: slider max`).toBe('-1');
  });

  test('Play on step 2 of 5 keeps the view on step 2', async () => {
    renderInSessionAt(2, 5);
    await click(playButton());
    await answerBufferSteps(0, BUFFER);
    await flushPromisesAndEffects();
    expect(timelinePosition(), 'at step 2 of 5, Play, 30 buffer steps answered').toBe(
      at(2, 5 + BUFFER)
    );
  });
});

describe('Step forward on a fresh session (no steps yet)', () => {
  test('answered with a state, it shows step 0 once, not step 1', async () => {
    renderFreshSession();
    await click(stepForwardButton());
    await waitThenAnswerStep(true, 'step forward on a fresh session');
    await flushPromisesAndEffects();
    const where = 'fresh session, Step forward answered with a state';
    expect(timelinePosition(), `${where}: the view`).toBe(at(0, 1));
    expect(sliderShows(), `${where}: the slider`).toEqual({ valueNow: '0', max: '0' });
  });

  test('answered with no state, the view stays at -1', async () => {
    renderFreshSession();
    await click(stepForwardButton());
    await waitThenAnswerStep(false, 'step forward on a fresh session');
    await flushPromisesAndEffects();
    expect(timelinePosition(), 'fresh session, Step forward answered with no state').toBe(
      at(-1, 0)
    );
  });

  test('Step forward then Play shows step 0, then buffers 30 more steps on step 0', async () => {
    renderFreshSession();
    await click(stepForwardButton());
    await click(playButton());
    await waitThenAnswerStep(true, 'step forward on a fresh session');
    await flushPromisesAndEffects();
    const where = 'fresh session, Step forward then Play, step answered';
    expect(timelinePosition(), `${where}: the view`).toBe(at(0, 1));
    await answerBufferSteps(0, BUFFER);
    await flushPromisesAndEffects();
    expect(timelinePosition(), `${where}, buffer finished: the view`).toBe(at(0, 1 + BUFFER));
    expect(fake.stepCalls, `${where}, buffer finished: step() calls (1 + 30)`).toBe(1 + BUFFER);
  });
});
