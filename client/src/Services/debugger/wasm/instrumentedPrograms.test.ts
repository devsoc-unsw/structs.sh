import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sourceOf } from './__tests__/programSource';
import { randomInput, randomProgram } from './__tests__/randomPrograms';
import { CLANG_TIMEOUT, outputOf } from './__tests__/recordingTestKit';
import { compileC } from './clang';
import { instrumentProgram } from './instrumenter';
import { createOutputLimit } from './outputLimit';
import { recordRun, type RunEnd } from './recording';
import { runWasi, WAITING_FOR_INPUT } from './run';

// The debugger shows a student a rewritten copy of their program, so the copy must do what the
// program does. Runs random C programs as compiled and as recorded, and compares them.
// RANDOM_PROGRAMS=5000 tries that many new programs, instead of the same ones each time.

const SAME_PROGRAMS = { numRuns: 100, seed: 312 };
const newPrograms = Number(process.env.RANDOM_PROGRAMS);
const PROGRAMS = newPrograms > 0 ? { numRuns: newPrograms } : SAME_PROGRAMS;
const TIMEOUT_MS = newPrograms > 0 ? 0 : CLANG_TIMEOUT;

type Input = { text: string; eof: boolean };
type Wasm = Uint8Array<ArrayBuffer>;

const howItEnded = (end: RunEnd) => ('waitingForInput' in end ? 'waiting for input' : end);

const asCompiled = async (wasm: Wasm, input: Input) => {
  let output = '';
  const onOutput = (text: string) => {
    output += text;
  };
  const end: RunEnd = await runWasi(wasm, { onOutput, input }).catch((error) =>
    error === WAITING_FOR_INPUT ? { waitingForInput: true } : { crashed: String(error.message) }
  );
  return { output: createOutputLimit()(output), end: howItEnded(end) };
};

const asRecorded = async (wasm: Wasm, input: Input, source: string) => {
  const noLimits = { statementLimit: Infinity, timeLimitMs: Infinity, sizeLimit: Infinity };
  const recording = await recordRun(await instrumentProgram(wasm, source), { input, ...noLimits });
  return { output: outputOf(recording), end: howItEnded(recording.end) };
};

describe('an instrumented program', () => {
  it(
    'prints and ends as it does without the debugger',
    async () => {
      await fc.assert(
        fc.asyncProperty(randomProgram, randomInput, async (program, input) => {
          const source = sourceOf(program);
          const compiled = await compileC('main.c', source);
          if (!compiled.ok) throw new Error(`doesn't compile: ${compiled.errors}\n${source}`);
          expect(
            await asRecorded(compiled.wasm, input, source),
            `given ${JSON.stringify(input)}, recorded against as compiled:\n${source}`
          ).toEqual(await asCompiled(compiled.wasm, input));
        }),
        PROGRAMS
      );
    },
    TIMEOUT_MS
  );
});
