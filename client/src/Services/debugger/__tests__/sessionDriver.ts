import { vi } from 'vitest';
import type { FakeRunnerWorker } from '../wasm/__tests__/runnerTestKit';
import type { CompileResult, Compiler } from '../wasm/compilerTypes';
import { WasmDebugger } from '../wasmDebugger';
import { createSessionHistory, hasMoreToDo } from './sessionHistory';
import { type Program, recordingOf } from './sessionPrograms';
import { RUN_TIME_LIMIT_MS, standbyRecorder } from './wasmDebuggerTestKit';

// Drives a WasmDebugger through the events of wasmDebugger.orders.test.ts.

/**
 * `which` picks one of the compiles or workers it could happen to. The page makes a call `atOnce`
 * in the same tick as the next one, so no promise settles in between.
 */
export type SessionEvent = { atOnce?: boolean } & (
  | { do: 'compile'; program: Program }
  | { do: 'step' }
  | { do: 'type a line' }
  | { do: 'send end-of-file' }
  | { do: 'interrupt' }
  | { do: 'close' }
  | { do: 'compiler answers'; which: number }
  | { do: 'worker loads'; which: number }
  | { do: 'worker answers'; which: number }
  | { do: 'worker reports an error'; which: number }
  | { do: 'worker fails'; which: number }
  | { do: 'time limit passes' }
);

type Compile = { program: Program; answer: (result: CompileResult) => void };

/** One is running a program and one is ready for the next run. */
const MOST_WORKERS = 2;

const wasmOf = (index: number) => new Uint8Array([index]);

/** Runs `events` in order, letting the page catch up after each. Gives what went wrong, or null. */
export const runSession = async (events: SessionEvent[]): Promise<string | null> => {
  // An order that failed can leave timers behind, which would fail the next one too.
  vi.clearAllTimers();
  const history = createSessionHistory();
  const programs: Program[] = [];
  let compiles: Compile[] = [];
  const loaded = new Set<FakeRunnerWorker>();
  const answered = new Map<FakeRunnerWorker, number>();
  let linesTyped = 0;
  let compilerDisposed = false;
  let stepProblem: string | null = null;
  const steps: { result: boolean | 'waiting' }[] = [];

  const compiler: Compiler = {
    compile: (_file, source) =>
      new Promise((resolve) => {
        compiles.push({ program: programs[Number(source)], answer: resolve });
      }),
    preload: (onStatus) => onStatus({ state: 'ready' }),
    dispose: () => {
      compilerDisposed = true;
      compiles.forEach(({ answer }) => answer({ ok: false, errors: 'The compiler was stopped.' }));
      compiles = [];
    },
  };
  const { recorder, workers } = standbyRecorder();
  const wasm = new WasmDebugger(compiler, recorder, async () => {});
  wasm.setEvents({
    sessionStarted: () => history.add({ type: 'sessionStarted' }),
    compileError: () => history.add({ type: 'compileError' }),
    typeDeclaration: () => history.add({ type: 'typeDeclaration' }),
    state: ({ location }) =>
      history.add({ type: 'state', file: location.fileName, line: location.lineNumber }),
    output: (text) => history.add({ type: 'output', text }),
    sessionEnded: () => history.add({ type: 'sessionEnded' }),
    compilerStatus: () => history.add({ type: 'compilerStatus' }),
  });

  const alive = () => workers.filter(({ terminated }) => !terminated);
  const unanswered = (worker: FakeRunnerWorker) =>
    worker.received.length - (answered.get(worker) ?? 0);
  const busy = () => alive().filter((worker) => unanswered(worker) > 0);
  const pick = <T>(from: T[], which: number): T | undefined => from[which % from.length];

  /** Gives whether it only loaded now, as a worker's messages each come in a tick of their own. */
  const load = (worker: FakeRunnerWorker | undefined): boolean => {
    if (!worker || loaded.has(worker)) return false;
    loaded.add(worker);
    worker.sendReady();
    return true;
  };
  const reportError = (worker: FakeRunnerWorker | undefined) => {
    if (!worker || load(worker)) return;
    answered.set(worker, (answered.get(worker) ?? 0) + 1);
    history.add({ type: 'runner failed' });
    worker.send({ type: 'error', message: 'the program could not be recorded' });
  };
  const answer = (worker: FakeRunnerWorker | undefined) => {
    if (!worker || load(worker)) return;
    const request = worker.received[answered.get(worker) ?? 0];
    answered.set(worker, (answered.get(worker) ?? 0) + 1);
    const { text = '', eof = false } = request.input ?? {};
    const input = { lines: text.split('\n').slice(0, -1), eof };
    worker.send({ type: 'recorded', recording: recordingOf(programs[request.wasm[0]], input) });
  };
  const fail = (worker: FakeRunnerWorker | undefined) => {
    if (!worker) return;
    if (unanswered(worker) > 0) history.add({ type: 'runner failed' });
    worker.crash('the worker failed');
  };
  const answerCompile = (compile: Compile | undefined) => {
    if (!compile) return;
    compiles = compiles.filter((other) => other !== compile);
    const { program } = compile;
    history.add({ type: 'compiler answered', file: `${programs.indexOf(program)}.c` });
    compile.answer(
      program.compiles
        ? { ok: true, wasm: wasmOf(programs.indexOf(program)) }
        : { ok: false, errors: 'error' }
    );
  };
  const step = () => {
    const pending: (typeof steps)[number] = { result: 'waiting' };
    const number = steps.push(pending);
    const run = history.running();
    wasm.step().then((result) => {
      pending.result = result;
      history.note(`step() ${number} gave ${result}`);
      if (!result && run && run === history.running() && hasMoreToDo(run))
        stepProblem = `step() ${number} gave up with more to do`;
    });
  };

  const perform = (event: SessionEvent) => {
    history.note(`${event.do}${event.atOnce ? ', and at once' : ''}`);
    switch (event.do) {
      case 'compile': {
        const index = programs.push({ ...event.program }) - 1;
        const file = `${index}.c`;
        history.add({ type: 'compile', file, program: programs[index] });
        wasm.start({ name: file, code: String(index) });
        return;
      }
      case 'step':
        step();
        return;
      case 'type a line': {
        const line = `line ${linesTyped}`;
        linesTyped += 1;
        history.add({ type: 'input', line });
        wasm.sendStdin(line);
        return;
      }
      case 'send end-of-file':
        history.add({ type: 'endOfFile' });
        wasm.sendEOF();
        return;
      case 'interrupt':
        history.add({ type: 'interrupt' });
        wasm.interrupt();
        return;
      case 'close':
        history.add({ type: 'close' });
        wasm.close();
        return;
      case 'compiler answers':
        answerCompile(pick(compiles, event.which));
        return;
      case 'worker loads':
        load(pick(alive(), event.which));
        return;
      case 'worker answers':
        answer(pick(busy(), event.which));
        return;
      case 'worker reports an error':
        reportError(pick(busy(), event.which));
        return;
      case 'worker fails':
        fail(pick(alive(), event.which));
        return;
      case 'time limit passes':
        if (busy().length > 0) history.add({ type: 'ran out of time' });
        vi.advanceTimersByTime(RUN_TIME_LIMIT_MS);
        return;
      default:
        event satisfies never;
    }
  };

  const problemAfter = (what: string): string | null => {
    const stage = history.stage();
    if (history.problem()) return history.problem();
    if (stepProblem) return stepProblem;
    if (stage === 'cut short') return `${what} left the session going`;
    if (busy().length > (stage === 'in a session' ? 1 : 0))
      return `${busy().length} workers were running programs while ${stage}`;
    if (alive().length > MOST_WORKERS) return `${alive().length} workers were alive`;
    if (alive().some((worker) => unanswered(worker) > 1)) return 'a busy worker was sent a program';
    if (stage === 'closed' && !compilerDisposed) return 'close() left the compiler running';
    if (stage === 'closed' && alive().length > 0)
      return `${alive().length} workers outlived close()`;
    return null;
  };

  const performAndCheck = async (event: SessionEvent): Promise<string | null> => {
    perform(event);
    await vi.advanceTimersByTimeAsync(0);
    return problemAfter(event.do);
  };

  const unfinishedStep = (): string | null => {
    const index = steps.findIndex(({ result }) => result === 'waiting');
    return index < 0 ? null : `step() ${index + 1} never finished`;
  };

  /** Answers everything outstanding, as the compiler and workers do in the end. */
  const settle = async (): Promise<string | null> => {
    await vi.advanceTimersByTimeAsync(0);
    while (compiles.length > 0 || busy().length > 0) {
      const what = compiles.length > 0 ? 'compiler answers' : 'worker answers';
      // eslint-disable-next-line no-await-in-loop
      const problem = await performAndCheck({ do: what, which: 0 });
      if (problem) return problem;
    }
    return unfinishedStep();
  };

  /** Settles, then steps any session left to its end, with no more input, and closes. */
  const finish = async (): Promise<string | null> => {
    let problem = await settle();
    if (!problem && history.stage() === 'compiling') return 'a compile was answered with nothing';
    if (!problem && history.stage() !== 'closed') {
      problem = (await performAndCheck({ do: 'send end-of-file' })) ?? (await settle());
      const mostSteps = 2 * Math.max(0, ...programs.map(({ statements }) => statements.length)) + 1;
      for (let i = 0; i < mostSteps && !problem; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        problem = await performAndCheck({ do: 'step' });
      }
      if (!problem && history.stage() === 'in a session') return 'stepping never ended the session';
      problem ??= (await performAndCheck({ do: 'close' })) ?? unfinishedStep();
    }
    if (problem) return problem;
    const statesPromised = steps.filter(({ result }) => result === true).length;
    if (statesPromised !== history.statesShown())
      return `step() said ${statesPromised} states arrived, but ${history.statesShown()} did`;
    return vi.getTimerCount() > 0 ? 'a timer was left running after close()' : null;
  };

  let problem: string | null = null;
  for (let i = 0; i < events.length && !problem; i += 1) {
    perform(events[i]);
    // No await at all after an event `atOnce`, as even one lets promises settle.
    // eslint-disable-next-line no-await-in-loop
    if (!events[i].atOnce) await vi.advanceTimersByTimeAsync(0);
    problem = problemAfter(events[i].do);
  }
  problem ??= await finish();
  return problem && `${problem}\nWhat happened, in order:\n${history.trace()}`;
};
