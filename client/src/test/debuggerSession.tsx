// Test helper: runs a debugger session the real way, through the Compile button and a debugger whose events
// the test fires, on files stored in `localStorage`.
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach } from 'vitest';
import { useCompilerStatusStore } from '@/Services/debugger/compilerStatusStore';
import { useDebuggerStore } from '@/Services/debugger/debuggerStore';
import type { Debugger, DebuggerEvents, SourceFile } from '@/Services/debugger/types';
import Controls from '@/visualiser-debugger/Component/Control/Controls';
import { LocalStorageFS } from '@/visualiser-debugger/Component/FileTree/FS/LocalStorageFS';
import { seedStorage, type TreeSpec } from '@/visualiser-debugger/Component/FileTree/FS/testTrees';
import useConsolePathStore from '@/visualiser-debugger/Store/consolePathStore';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import { onboardingStore } from '@/visualiser-debugger/Store/onboardingStore';
import { useSaveStatusStore } from '@/visualiser-debugger/Store/saveStatusStore';
import { useToastStateStore } from '@/visualiser-debugger/Store/toastStateStore';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';

class DebuggerOnCue implements Debugger {
  events: DebuggerEvents | null = null;

  startedFiles: SourceFile[] = [];

  setEvents(events: DebuggerEvents) {
    this.events = events;
  }

  start(file: SourceFile) {
    this.startedFiles.push(file);
  }

  step() {
    return Promise.resolve(false);
  }

  sendStdin() {}

  sendEOF() {}

  interrupt() {}

  close() {}
}

const storesTouched = [
  useCompilerStatusStore,
  useConsolePathStore,
  useDebuggerStore,
  useFrontendStateStore,
  useGlobalStore,
  onboardingStore,
  useSaveStatusStore,
  useToastStateStore,
  useUserFsStateStore,
] as { getState(): object; setState(state: object, replace: true): void }[];
const statesAtLoad = storesTouched.map((store) => store.getState());

let fake = new DebuggerOnCue();

/** Call once at the top of a test file: a new debugger for each test, and every store as it was after it. */
export const resetDebuggerAroundEachTest = () => {
  beforeEach(() => {
    localStorage.clear();
    fake = new DebuggerOnCue();
    useDebuggerStore.setState({ activeDebugger: fake });
  });
  afterEach(() => {
    localStorage.clear();
    storesTouched.forEach((store, i) => store.setState(statesAtLoad[i], true));
  });
};

/** Stores the files and shows `ui` next to the Compile button, with no file open. */
export const renderWithFiles = (files: TreeSpec, ui: ReactNode) => {
  seedStorage(files);
  useUserFsStateStore.setState({ fileSystem: new LocalStorageFS() });
  return render(
    <>
      <Controls showConsole={() => {}} />
      {ui}
    </>
  );
};

/** Selects a file by its path, as a click on it in the file pane does, or closes the open one (''). */
export const openFile = (path: string) =>
  act(() => {
    const files = useUserFsStateStore.getState();
    if (path === '') files.resetRootPaths();
    else files.selectFile(path, path.slice(0, path.lastIndexOf('/')));
  });

export const clickCompile = () =>
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: 'Compile' }));
  });

/** Names of the files the debugger was asked to compile, in order. */
export const compiledFiles = () => fake.startedFiles.map(({ name }) => name);

/** Fires debugger events one after the other, within one update of the page. */
export const fire = (send: (events: DebuggerEvents) => void) =>
  act(() => {
    if (!fake.events) throw new Error('test setup: Controls never gave the debugger its events');
    send(fake.events);
  });

/** Compiles the open file and starts its session. */
export const startSession = () => {
  clickCompile();
  fire((events) => events.sessionStarted());
};

export const endSession = () => fire((events) => events.sessionEnded());
