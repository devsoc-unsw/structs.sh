import { describeEnd, describeFailure } from '../formatRecording';
import { describeProgram, type Program, recordingOf, type TypedInput } from './sessionPrograms';

// What the page was sent in one order of wasmDebugger.orders.test.ts, and what was wrong with it.

type Entry =
  /** What the user did. */
  | { type: 'compile'; file: string; program: Program }
  | { type: 'input'; line: string }
  | { type: 'endOfFile' }
  | { type: 'interrupt' }
  | { type: 'close' }
  | { type: 'compiler answered'; file: string }
  /** What happened to the worker running the program. */
  | { type: 'runner failed' }
  | { type: 'ran out of time' }
  /** What the page was sent. */
  | { type: 'compilerStatus' }
  | { type: 'sessionStarted' }
  | { type: 'compileError' }
  | { type: 'typeDeclaration' }
  | { type: 'state'; file: string; line: number }
  | { type: 'output'; text: string }
  | { type: 'sessionEnded' };

/** Why a session may end before its program does. */
type CutShort = 'interrupted' | 'runner failed' | 'ran out of time';

type Run = {
  file: string;
  program: Program;
  input: TypedInput;
  /** Each output the page was sent. The last one before the end says why it ended. */
  outputs: string[];
  steps: number;
  /** How many lines had been typed each time the place it's paused was shown. */
  pausesShownAt: number[];
};

type Stage =
  | { stage: 'nothing running' }
  | { stage: 'compiling'; run: Run; answered: boolean }
  | { stage: 'in a session'; run: Run; typesSent: number }
  | { stage: 'cut short'; run: Run; reason: CutShort }
  | { stage: 'closed' };

/** How the message of a session cut short starts. */
const CUT_SHORT_MESSAGES: Record<CutShort, string> = {
  interrupted: describeFailure({ stopped: true }),
  'runner failed': describeFailure({ error: '' }).trimEnd(),
  'ran out of time': describeFailure({ timedOut: true }),
};

const show = (value: unknown) => JSON.stringify(value);

const recordingFor = (run: Run) => recordingOf(run.program, run.input);

/** What the program prints in its first `steps` steps, and before them. */
const outputOf = (run: Run, steps: number) => {
  const recording = recordingFor(run);
  const outputs = recording.steps.slice(0, steps).map(({ output }) => output);
  return [recording.outputBeforeFirstStep, ...outputs].join('');
};

const pauseOf = (run: Run) => {
  const { end } = recordingFor(run);
  return 'waitingForInput' in end ? end.at?.line : undefined;
};

const pauseShown = (run: Run) => run.pausesShownAt.includes(run.input.lines.length);

const wrongState = (run: Run, line: number): string | null => {
  const { steps } = recordingFor(run);
  const paused = run.steps === steps.length;
  const expectedLine = paused ? pauseOf(run) : steps[run.steps].line;
  const after = `after ${run.steps} of ${steps.length} steps`;
  if (expectedLine === undefined) return `showed line ${line} ${after}, with nothing left to show`;
  if (line !== expectedLine) return `showed line ${line} ${after}, not line ${expectedLine}`;
  if (paused && pauseShown(run)) return `showed the pause on line ${line} twice`;
  const expected = outputOf(run, run.steps);
  const printed = run.outputs.join('');
  return printed === expected
    ? null
    : `on line ${line} the console had ${show(printed)}, expected ${show(expected)}`;
};

/** What was printed before the message saying why the session ended, and that message. */
const lastWords = (run: Run) => ({
  message: run.outputs.at(-1) ?? '',
  printed: run.outputs.slice(0, -1).join(''),
});

const wrongCutShort = (run: Run, reason: CutShort): string | null => {
  const { message, printed } = lastWords(run);
  if (!message.startsWith(CUT_SHORT_MESSAGES[reason]))
    return `ended with ${show(message)} after it was cut short: ${reason}`;
  const shown = outputOf(run, run.steps);
  return shown.startsWith(printed)
    ? null
    : `printed ${show(printed)}, but its ${run.steps} steps print ${show(shown)}`;
};

const wrongEnd = (run: Run): string | null => {
  const { message, printed } = lastWords(run);
  const { steps, end } = recordingFor(run);
  if ('waitingForInput' in end) return `ended with ${show(message)} while waiting for input`;
  if (message !== describeEnd(end)) return `ended with ${show(message)}, not ${show(end)}`;
  return run.steps === steps.length && printed === outputOf(run, steps.length)
    ? null
    : `ended after ${run.steps} of ${steps.length} steps, having printed ${show(printed)}`;
};

/** Whether stepping should show, print or end something, with the input typed so far. */
export const hasMoreToDo = (run: Run) => {
  const { steps, end } = recordingFor(run);
  return (
    !('waitingForInput' in end) ||
    run.steps < steps.length ||
    (pauseOf(run) !== undefined && !pauseShown(run)) ||
    run.outputs.join('') !== outputOf(run, steps.length)
  );
};

/** Follows what the page is sent, against what the programs do, and notes the first thing wrong. */
export const createSessionHistory = () => {
  const trace: string[] = [];
  let stage: Stage = { stage: 'nothing running' };
  let problem: string | null = null;
  let statesShown = 0;

  const check = (entry: Entry): string | null => {
    switch (entry.type) {
      case 'compile': {
        const { file, program } = entry;
        const input = { lines: [], eof: false };
        const run: Run = { file, program, input, outputs: [], steps: 0, pausesShownAt: [] };
        stage = { stage: 'compiling', run, answered: false };
        return null;
      }
      case 'compiler answered':
        if (stage.stage === 'compiling' && stage.run.file === entry.file) stage.answered = true;
        return null;
      case 'input':
        if (stage.stage === 'in a session' && !stage.run.input.eof)
          stage.run.input.lines.push(entry.line);
        return null;
      case 'endOfFile':
        if (stage.stage === 'in a session') stage.run.input.eof = true;
        return null;
      case 'interrupt':
        if (stage.stage === 'compiling') stage = { stage: 'nothing running' };
        if (stage.stage === 'in a session')
          stage = { stage: 'cut short', run: stage.run, reason: 'interrupted' };
        return null;
      case 'runner failed':
      case 'ran out of time':
        if (stage.stage === 'in a session')
          stage = { stage: 'cut short', run: stage.run, reason: entry.type };
        return null;
      case 'close':
        stage = { stage: 'closed' };
        return null;
      case 'compilerStatus':
        return stage.stage === 'closed' ? 'a compiler status arrived while closed' : null;
      case 'sessionStarted':
        if (stage.stage !== 'compiling') return `a session started while ${stage.stage}`;
        if (!stage.answered) return `a session started before ${stage.run.file} compiled`;
        if (!stage.run.program.compiles) return `${stage.run.file} started, but doesn't compile`;
        stage = { stage: 'in a session', run: stage.run, typesSent: 0 };
        return null;
      case 'compileError':
        if (stage.stage !== 'compiling') return `a compile error arrived while ${stage.stage}`;
        if (!stage.answered) return `an error arrived before ${stage.run.file} was compiled`;
        if (stage.run.program.compiles) return `${stage.run.file} compiles, but gave an error`;
        stage = { stage: 'nothing running' };
        return null;
      case 'typeDeclaration':
        if (stage.stage !== 'in a session') return `a type arrived while ${stage.stage}`;
        stage.typesSent += 1;
        return stage.typesSent > 1 || stage.run.steps > 0 ? 'the types came again, or late' : null;
      case 'state': {
        if (stage.stage !== 'in a session') return `a state arrived while ${stage.stage}`;
        statesShown += 1;
        const { run } = stage;
        if (entry.file !== run.file) return `a state of ${entry.file} arrived during ${run.file}`;
        if (stage.typesSent !== 1) return 'a state arrived before the types';
        const wrong = wrongState(run, entry.line);
        if (run.steps < recordingFor(run).steps.length) run.steps += 1;
        else run.pausesShownAt.push(run.input.lines.length);
        return wrong;
      }
      case 'output':
        if (stage.stage !== 'in a session' && stage.stage !== 'cut short')
          return `output arrived while ${stage.stage}`;
        stage.run.outputs.push(entry.text);
        return null;
      case 'sessionEnded': {
        const ended = stage;
        if (ended.stage !== 'in a session' && ended.stage !== 'cut short')
          return `a session ended while ${ended.stage}`;
        stage = { stage: 'nothing running' };
        return ended.stage === 'cut short'
          ? wrongCutShort(ended.run, ended.reason)
          : wrongEnd(ended.run);
      }
      default:
        return entry satisfies never;
    }
  };

  return {
    add(entry: Entry) {
      const { type, ...rest } = entry;
      const details = 'program' in rest ? `${rest.file}: ${describeProgram(rest.program)}` : rest;
      const shown =
        typeof details === 'string' ? details : Object.values(details).map(show).join(' ');
      trace.push(`    ${type} ${shown}`.trimEnd());
      const found = check(entry);
      problem ??= found;
    },
    /** Adds what the test did to the trace, which `add` lists the results of. */
    note: (what: string) => trace.push(`  ${what}`),
    problem: () => problem,
    stage: () => stage.stage,
    statesShown: () => statesShown,
    /** The run whose session is going, if any. */
    running: () => (stage.stage === 'in a session' ? stage.run : null),
    trace: () => trace.join('\n'),
  };
};
