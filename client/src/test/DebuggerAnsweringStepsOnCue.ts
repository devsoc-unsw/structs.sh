import type { Debugger, DebuggerEvents, SourceFile } from '@/Services/debugger/types';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';

/** A debugger whose steps wait until the test answers them, oldest first. */
export class DebuggerAnsweringStepsOnCue implements Debugger {
  events: DebuggerEvents | null = null;

  stepCalls = 0;

  startedFiles: SourceFile[] = [];

  private unanswered: ((gotState: boolean) => void)[] = [];

  private line = 1;

  setEvents(events: DebuggerEvents) {
    this.events = events;
  }

  start(file: SourceFile) {
    this.startedFiles.push(file);
  }

  step() {
    this.stepCalls += 1;
    return new Promise<boolean>((resolve) => {
      this.unanswered.push(resolve);
    });
  }

  get unansweredSteps() {
    return this.unanswered.length;
  }

  emitState() {
    if (!this.events) throw new Error('test setup: Controls never gave the debugger its events');
    const location = {
      fileName: 'main.c',
      lineText: '',
      lineNumber: this.line++,
      function: 'main',
    };
    const state: ProgramState = { location, variables: {}, heap: {} };
    this.events.state(state);
  }

  answerOldestStep(withState: boolean) {
    const resolve = this.unanswered.shift();
    if (!resolve) throw new Error('test setup: no step request is waiting for an answer');
    if (withState) this.emitState();
    resolve(withState);
  }

  sendStdin() {}

  sendEOF() {}

  interrupt() {}

  close() {}
}
