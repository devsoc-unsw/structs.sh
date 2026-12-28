// Checkpoint 2b.3 properties for the debugger console: what it shows for the
// lines typed and how the program should run on them, what its input holds,
// and where its cursor is drawn. The models live in consoleWatch.ts,
// draftLine.ts, stdinRun.ts and consoleChecks.ts (unit tested in Node), the
// extraction in consoleExtractor.ts.
import { always, next } from '@antithesishq/bombadil';
import { consoleInputCell } from './consoleExtractor.ts';
import { inputValueOf, PROMPT } from './consoleWatch.ts';
import { stepCell } from './stepExtractor.ts';

/**
 * The console shows the typed lines and the program's own output, in order,
 * its prompts by the time it waits for the answer (B13), and its end exactly
 * when it ended; what it showed stays (consoleProblem, growthProblem).
 */
export const consoleShowsRun = always(() => stepCell.current.console.problem === null);

type ExpectedInput = { value: string; requestId: number | null };

/** What the input should hold now, and the session it is in, if any. */
function expectedInput(): ExpectedInput {
  const { watch } = stepCell.current.console;
  return { value: inputValueOf(watch), requestId: watch.status === 'noSession' ? null : watch.requestId };
}

/** `before`: what the input should have held one state earlier. */
function isInputKept(before: ExpectedInput): boolean {
  const input = consoleInputCell.current;
  if (input === null) return true;
  const now = expectedInput();
  const justStarted = now.requestId !== null && now.requestId !== before.requestId;
  const allowed = [now.value, before.value, ...(justStarted ? [PROMPT] : [])];
  return input.mirror === input.value && allowed.includes(input.value);
}

/**
 * The console's input holds the prompt, the draft or both, as typed
 * (consoleWatch.ts), and its mirror always shows exactly what it holds (B12).
 * The input may still hold what it should have one state earlier: the page
 * resets it in an effect just after a session starts or ends, which a slow
 * page has been seen to paint first. Compile shows the prompt first, so a
 * session started within one state of it (enterThenCompile) may still show
 * that. Any other value is a lost or kept line.
 */
export const consoleInputKept = always(() => {
  const before = expectedInput();
  return next(() => isInputKept(before));
});

const isCaretRight = (): boolean => stepCell.current.console.caret === null;

/**
 * The cursor is drawn at the caret of the console's input, which is where the
 * keys typed put it: after Enter and in a new session, at the end (B12). A
 * slow page is allowed to draw it one state late.
 */
export const consoleCaretDrawn = always(() => isCaretRight() || next(isCaretRight));
