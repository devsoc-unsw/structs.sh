// Checkpoint 2b.3 properties for the debugger console: what it shows for the
// lines typed and how the program should run on them, and what its input
// holds. The models live in consoleWatch.ts, stdinRun.ts and consoleChecks.ts
// (unit tested in Node), the extraction in consoleExtractor.ts.
import { always, next } from '@antithesishq/bombadil';
import { consoleInputCell } from './consoleExtractor.ts';
import { inputValueOf } from './consoleWatch.ts';
import { stepCell } from './stepExtractor.ts';

/** The console shows the typed lines and the program's own, in order, and its end exactly when it ended (consoleProblem). */
export const consoleShowsRun = always(() => stepCell.current.console.problem === null);

const expectedInput = (): string => inputValueOf(stepCell.current.console.watch);

/** `before`: what the input should have held one state earlier. */
function isInputKept(before: string): boolean {
  const input = consoleInputCell.current;
  if (input === null) return true;
  return input.mirror === input.value && (input.value === expectedInput() || input.value === before);
}

/**
 * The console's input holds the prompt, the draft or both, as typed
 * (consoleWatch.ts), and its mirror always shows exactly what it holds (B12).
 * The input may still hold what it should have one state earlier: the page
 * resets it in an effect just after a session starts or ends, which a slow
 * page has been seen to paint first. Any other value is a lost or kept line.
 */
export const consoleInputKept = always(() => {
  const before = expectedInput();
  return next(() => isInputKept(before));
});
