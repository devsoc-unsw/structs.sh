// Pure discriminated-union driver state machine for Checkpoint 3c.2 actions
// (persistActions.ts): replaces mutable flags with explicit stages (`idle`,
// `holding`, `reloading`, `retrying`), enforces completion gates so unfinished
// runs are never abandoned, and waits for exact storage persistence before
// skipping healthy runs. No Bombadil imports; unit tested in Node.
import type { SavedPersistTry } from './persistChecks.ts';
import { scenarioAt, scenarioSteps, type PersistStep } from './persistPlan.ts';
import type { PersistWatch } from './persistWatch.ts';

export type DriverState =
  | { stage: 'idle'; cycle: number; steps: readonly PersistStep[] }
  | { stage: 'holding'; cycle: number; steps: readonly PersistStep[]; since: number }
  | { stage: 'reloading'; cycle: number; steps: readonly PersistStep[]; fromArrival: string | null; setupDone: boolean }
  | { stage: 'retrying'; cycle: number; steps: readonly PersistStep[]; cookieSet: boolean };

export type DriverView = {
  arrival: string | null;
  loading: boolean;
  status: PersistWatch['status'];
  pickedSlot: number | null;
  storageMatched: boolean;
  hasSlot: (index: number) => boolean;
  hasRun: boolean;
  hasSkip: boolean;
  hasTryAgain: boolean;
};

export type DriverCommand =
  | { type: 'wait' }
  | { type: 'reload' }
  | { type: 'seedYesterday' }
  | { type: 'seedFresh' }
  | { type: 'seedCorrupt'; cycle: number }
  | { type: 'loadReply'; reply: 'status-404' | 'status-503' }
  | { type: 'clickSlot'; index: number }
  | { type: 'clickRun' }
  | { type: 'clickSkip' }
  | { type: 'syncStorage'; tries: readonly SavedPersistTry[] }
  | { type: 'broadcastRun'; key: string; arrangement: readonly number[]; score: number; goal: boolean }
  | { type: 'broadcastResult'; key: string; arrangement: readonly number[]; score: number }
  | { type: 'failWrites' }
  | { type: 'chooseQuicksort' }
  | { type: 'clickTryAgain' };

export const initialDriverState = (): DriverState => ({
  stage: 'idle',
  cycle: 0,
  steps: scenarioSteps(scenarioAt(0), 0),
});

/** Whether a reload is still under way, so the driver goes on whatever the old page waits for. */
export const beforeArrival = (state: DriverState, arrival: string | null): boolean =>
  state.stage === 'reloading' && (!state.setupDone || arrival === null || arrival === state.fromArrival);

const pop = (s: DriverState): DriverState => ({ stage: 'idle', cycle: s.cycle, steps: s.steps.slice(1) });
const wait = (state: DriverState): { state: DriverState; command: DriverCommand } => ({ state, command: { type: 'wait' } });

/** Advances the pure driver state machine one step and emits the next command. */
export function driverStep(state: DriverState, view: DriverView, now: number): { state: DriverState; command: DriverCommand } {
  if (state.stage === 'reloading') {
    if (!state.setupDone) {
      return { state: { ...state, setupDone: true }, command: { type: 'reload' } };
    }
    if (view.arrival !== null && view.arrival !== state.fromArrival) {
      return view.loading ? wait(state) : driverStep(pop(state), view, now);
    }
    return { state, command: { type: 'reload' } };
  }

  const step = state.steps.at(0);
  if (step === undefined) return wait(state);

  if (state.stage === 'retrying') {
    if (view.status !== 'notice') return wait(state);
    if (!state.cookieSet) return { state: { ...state, cookieSet: true }, command: { type: 'chooseQuicksort' } };
    if (!view.hasTryAgain) return wait(state);
    return { state: pop(state), command: { type: 'clickTryAgain' } };
  }

  switch (step.type) {
    case 'seedYesterday':
      return { state: { stage: 'reloading', cycle: state.cycle, steps: state.steps, fromArrival: view.arrival, setupDone: false }, command: { type: 'seedYesterday' } };
    case 'seedFresh':
      return { state: { stage: 'reloading', cycle: state.cycle, steps: state.steps, fromArrival: view.arrival, setupDone: false }, command: { type: 'seedFresh' } };
    case 'seedCorrupt':
      return { state: { stage: 'reloading', cycle: state.cycle, steps: state.steps, fromArrival: view.arrival, setupDone: false }, command: { type: 'seedCorrupt', cycle: step.cycle } };
    case 'loadReply':
      return { state: { stage: 'reloading', cycle: state.cycle, steps: state.steps, fromArrival: view.arrival, setupDone: false }, command: { type: 'loadReply', reply: step.reply } };
    case 'swap': {
      if (view.status !== 'ready') return wait(state);
      const want = view.pickedSlot === null ? step.from : view.pickedSlot === step.from ? step.to : view.pickedSlot;
      if (!view.hasSlot(want)) return wait(state);
      const next = view.pickedSlot === step.from && want === step.to ? pop(state) : state;
      return { state: next, command: { type: 'clickSlot', index: want } };
    }
    case 'run': {
      if (view.status !== 'ready' || !view.hasRun) return wait(state);
      return { state: pop(state), command: { type: 'clickRun' } };
    }
    case 'holdAndSkip': {
      if (view.status === 'scoring') return wait(state);
      if (view.status !== 'running') return driverStep(pop(state), view, now);
      if (state.stage !== 'holding') return wait({ stage: 'holding', cycle: state.cycle, steps: state.steps, since: now });
      // Require exact storage persistence (and elapsed hold window) before clicking Skip.
      if (now - state.since < step.ms || !view.storageMatched || !view.hasSkip) return wait(state);
      return { state: pop(state), command: { type: 'clickSkip' } };
    }
    case 'holdRunning': {
      if (view.status !== 'running') return wait(state);
      if (state.stage !== 'holding') return wait({ stage: 'holding', cycle: state.cycle, steps: state.steps, since: now });
      return now - state.since < step.ms ? wait(state) : driverStep(pop(state), view, now);
    }
    case 'reloadMidGame':
      if (view.status !== 'ready' || !view.storageMatched) return wait(state);
      return { state: { stage: 'reloading', cycle: state.cycle, steps: state.steps, fromArrival: view.arrival, setupDone: true }, command: { type: 'reload' } };
    case 'reloadMidRun':
      if (view.status !== 'running' || !view.storageMatched) return wait(state);
      return { state: { stage: 'reloading', cycle: state.cycle, steps: state.steps, fromArrival: view.arrival, setupDone: true }, command: { type: 'reload' } };
    case 'reloadClean':
      if (view.status === 'running' || view.status === 'scoring') return wait(state);
      return { state: { stage: 'reloading', cycle: state.cycle, steps: state.steps, fromArrival: view.arrival, setupDone: true }, command: { type: 'reload' } };
    case 'syncStorage':
      if (view.status !== 'ready') return wait(state);
      return { state: pop(state), command: { type: 'syncStorage', tries: step.tries } };
    case 'broadcastRun':
      if (view.status !== 'ready') return wait(state);
      return { state: pop(state), command: { type: 'broadcastRun', key: step.key, arrangement: step.arrangement, score: step.score, goal: step.goal } };
    case 'broadcastResult':
      if (view.status !== 'running') return wait(state);
      return { state: pop(state), command: { type: 'broadcastResult', key: step.key, arrangement: step.arrangement, score: step.score } };
    case 'failWrites':
      if (view.status !== 'ready') return wait(state);
      return { state: pop(state), command: { type: 'failWrites' } };
    case 'retryCrumb':
      if (view.status !== 'notice') return wait(state);
      return { state: { stage: 'retrying', cycle: state.cycle, steps: state.steps, cookieSet: true }, command: { type: 'chooseQuicksort' } };
    case 'settle': {
      // Never abandon an active run, scoring try, or loading state!
      if (view.loading || view.status === 'running' || view.status === 'scoring' || !view.storageMatched) return wait(state);
      if (state.stage !== 'holding') return wait({ stage: 'holding', cycle: state.cycle, steps: state.steps, since: now });
      return now - state.since < step.ms ? wait(state) : driverStep(pop(state), view, now);
    }
    case 'nextScenario': {
      const nextCycle = state.cycle + 1;
      const nextState: DriverState = { stage: 'idle', cycle: nextCycle, steps: scenarioSteps(scenarioAt(nextCycle), nextCycle) };
      return driverStep(nextState, view, now);
    }
    default:
      return step satisfies never;
  }
}
