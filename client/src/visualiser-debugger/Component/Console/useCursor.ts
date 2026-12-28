import { useEffect, useLayoutEffect, useState } from 'react';
import { useDebuggerStore } from '@/Services/debugger/debuggerStore';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';

/** Where the input's own caret is: the moving end of a selection, if there is one. */
const caretOf = ({ selectionStart, selectionEnd, selectionDirection }: HTMLInputElement) =>
  (selectionDirection === 'backward' ? selectionStart : selectionEnd) ?? 0;

function useCursor(
  content: string,
  inputRef: React.RefObject<HTMLInputElement | null>,
  clearInput: () => void,
  scrollToBottom: () => void
) {
  const activeDebugger = useDebuggerStore((state) => state.activeDebugger);
  const appendConsoleChunk = useGlobalStore((state) => state.appendConsoleChunks);
  const setActive = useFrontendStateStore((state) => state.setActive);

  const [cursorPosition, setCursorPosition] = useState(content.length);
  const [isBlinkPaused, setIsBlinkPaused] = useState(true);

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

  let timeoutRef: NodeJS.Timeout;

  function pauseWithTimeout() {
    setIsBlinkPaused(true);

    clearTimeout(timeoutRef);

    timeoutRef = setTimeout(() => {
      setIsBlinkPaused(false);
    }, 500);
  }

  function handleKeyAction(key: string, ctrlKey: boolean) {
    if (!activeDebugger) return;

    if (key === 'Enter') {
      activeDebugger.sendStdin(content);
      appendConsoleChunk(`${content}\n`);
      // At an empty prompt the text stays the same, and so would the caret.
      inputRef.current?.setSelectionRange(content.length, content.length);
      clearInput();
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
    setIsBlinkPaused(false);
  }

  function handleOnBlur() {
    setIsBlinkPaused(true);
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    const { key, ctrlKey } = event;
    pauseWithTimeout();

    handleKeyAction(key, ctrlKey);
  }

  return {
    handleOnFocus,
    handleOnBlur,
    handleKeyDown,
    cursorPosition,
    paused: isBlinkPaused,
  };
}

export default useCursor;
