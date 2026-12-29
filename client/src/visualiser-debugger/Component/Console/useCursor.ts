import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { useDebuggerStore } from '@/Services/debugger/debuggerStore';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';

export type BlinkState =
  | { status: 'blurred' }
  | { status: 'blinking' }
  | { status: 'paused'; requestId: number };

export type BlinkEvent =
  | { type: 'focus' }
  | { type: 'blur' }
  | { type: 'keyDown'; requestId: number }
  | { type: 'timeout'; requestId: number };

export const INITIAL_BLINK: BlinkState = { status: 'blurred' };

/** Pure caret-blink lifecycle: paused briefly after typing, blinking while focused, paused while blurred. */
export function blinkTransition(state: BlinkState, event: BlinkEvent): BlinkState {
  switch (event.type) {
    case 'focus':
      return { status: 'blinking' };
    case 'blur':
      return { status: 'blurred' };
    case 'keyDown':
      return { status: 'paused', requestId: event.requestId };
    case 'timeout':
      return state.status === 'paused' && state.requestId === event.requestId
        ? { status: 'blinking' }
        : state;
    default:
      return event satisfies never;
  }
}

/** Where the input's own caret is: the moving end of a selection, if there is one. */
const caretOf = ({ selectionStart, selectionEnd, selectionDirection }: HTMLInputElement) =>
  (selectionDirection === 'backward' ? selectionStart : selectionEnd) ?? 0;

function useCursor(
  content: string,
  inputRef: React.RefObject<HTMLInputElement | null>,
  onEnter: () => void,
  scrollToBottom: () => void
) {
  const activeDebugger = useDebuggerStore((state) => state.activeDebugger);
  const appendConsoleChunk = useGlobalStore((state) => state.appendConsoleChunks);
  const setActive = useFrontendStateStore((state) => state.setActive);

  const [cursorPosition, setCursorPosition] = useState(content.length);
  const [blink, dispatchBlink] = useReducer(blinkTransition, INITIAL_BLINK);
  const nextRequestId = useRef(0);

  // The browser moves the input's caret, so read it instead of working it out
  // from the keys: as soon as the text changes, and whenever the caret moves.
  useLayoutEffect(() => {
    if (inputRef.current) setCursorPosition(caretOf(inputRef.current));
  }, [content, inputRef]);

  // Not React's onSelect, which hears of a held key only once it is released.
  useEffect(() => {
    const followCaret = () => {
      if (inputRef.current) setCursorPosition(caretOf(inputRef.current));
    };
    document.addEventListener('selectionchange', followCaret);
    return () => document.removeEventListener('selectionchange', followCaret);
  }, [inputRef]);

  useEffect(() => {
    if (blink.status !== 'paused') return undefined;
    const { requestId } = blink;
    const timer = setTimeout(() => dispatchBlink({ type: 'timeout', requestId }), 500);
    return () => clearTimeout(timer);
  }, [blink]);

  function handleKeyAction(key: string, ctrlKey: boolean) {
    if (!activeDebugger) return;

    if (key === 'Enter') {
      activeDebugger.sendStdin(content);
      appendConsoleChunk(`${content}\n`);
      // At an empty prompt the text stays the same, and so would the caret.
      inputRef.current?.setSelectionRange(content.length, content.length);
      onEnter();
      scrollToBottom();
    }

    if (ctrlKey && key === 'd') {
      activeDebugger.sendEOF();
    }

    if (ctrlKey && key === 'c') {
      activeDebugger.interrupt();
      setActive(false);
    }
  }

  function handleOnFocus() {
    dispatchBlink({ type: 'focus' });
  }

  function handleOnBlur() {
    dispatchBlink({ type: 'blur' });
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    const { key, ctrlKey } = event;
    nextRequestId.current += 1;
    dispatchBlink({ type: 'keyDown', requestId: nextRequestId.current });

    handleKeyAction(key, ctrlKey);
  }

  return {
    handleOnFocus,
    handleOnBlur,
    handleKeyDown,
    cursorPosition,
    paused: blink.status !== 'blinking',
  };
}

export default useCursor;
