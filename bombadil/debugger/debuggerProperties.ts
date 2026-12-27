// Checkpoint 2a.1 properties for the debugger's compile lifecycle. The
// predicates live in debuggerChecks.ts and the compile watch in
// compileWatch.ts, both unit tested in Node.
import { always, eventually, next } from '@antithesishq/bombadil';
import {
  areControlsConsistent,
  hasEngineFailure,
  isCompilingPageReset,
  isOutcomeExpected,
  isSessionCommandForProgram,
  parseSessionCommands,
} from './debuggerChecks.ts';
import type { CompileWatch } from './compileWatch.ts';
import {
  debuggerCell,
  debuggerRouteCell,
  tourOpenCell,
  sessionCell,
  tourSkipClickedCell,
} from './debuggerExtractor.ts';

const compileWatch = (): CompileWatch => sessionCell.current.compile;

const isLoadingCompiler = (): boolean => {
  const page = debuggerCell.current;
  return page.kind === 'present' && page.compilerLoad.kind === 'loading';
};

/** On /debugger the controls appear within 10s. */
export const debuggerLoads = always(() => {
  if (!debuggerRouteCell.current || debuggerCell.current.kind === 'present') return true;
  return eventually(() => debuggerCell.current.kind === 'present').within(10, 'seconds');
});

/** The "Loading compiler N%" status goes away within 30s. */
export const compilerFinishesLoading = always(() => {
  if (!isLoadingCompiler()) return true;
  return eventually(() => !isLoadingCompiler()).within(30, 'seconds');
});

/** Compile stays enabled, and the step buttons, timeline and highlight agree. */
export const debuggerControlsConsistent = always(() => areControlsConsistent(debuggerCell.current));

/** While compiling, the session is cleared and the console is empty. */
export const compilingPageReset = always(() =>
  isCompilingPageReset(compileWatch(), debuggerCell.current),
);

/** Valid code starts a session, broken code reports its own error with the controls idle, and hand-typed code does either. */
export const compileOutcomeExpected = always(() =>
  isOutcomeExpected(compileWatch(), debuggerCell.current),
);

/**
 * A started session's console names exactly the compiled program. Gated on
 * `fileSwitched` until B3 is fixed (see docs/bombadil-findings.md).
 */
export const sessionCommandMatchesProgram = always(() =>
  isSessionCommandForProgram(compileWatch(), debuggerCell.current),
);

/**
 * The compile whose session has started without its gcc line in the console yet, or null.
 */
const requestAwaitingCommand = (): number | null => {
  const { compile: watch } = sessionCell.current;
  const page = debuggerCell.current;
  if (watch.status !== 'started' || page.kind === 'absent') return null;
  return parseSessionCommands(page.consoleLines).length === 0 ? watch.requestId : null;
};

/**
 * A started session prints its gcc line within two more states. A time limit
 * would let the next compile, which clears the console, hide a missing line.
 */
export const sessionCommandPrinted = always(() => {
  const requestId = requestAwaitingCommand();
  if (requestId === null) return true;
  const printed = () => requestAwaitingCommand() !== requestId;
  return next(() => printed() || next(printed));
});

/** Every compile stops compiling within 30s: it settles, is superseded or the page reloads. */
export const compileSettles = always(() => {
  const watch = compileWatch();
  if (watch.status !== 'compiling') return true;
  const { requestId } = watch;
  return eventually(() => {
    const now = compileWatch();
    return now.status !== 'compiling' || now.requestId !== requestId;
  }).within(30, 'seconds');
});

/** The console never reports a crashed compiler or program runner. */
export const noEngineFailure = always(() => {
  const page = debuggerCell.current;
  return page.kind === 'absent' || !hasEngineFailure(page.consoleLines);
});

/** After Skip is clicked, the onboarding tour's tooltip is gone within 2s. */
export const tourDismissed = always(() => {
  if (!tourSkipClickedCell.current) return true;
  return eventually(() => !tourOpenCell.current).within(2, 'seconds');
});
