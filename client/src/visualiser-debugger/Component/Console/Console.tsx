// TODO: Proper rework on this file => we want to re-design this anyway. I can't fix lint now because it will potentially change functioanlity of the file
import { useEffect, useRef, useState } from 'react';
import styles from '@/styles/Console.module.css';
import classNames from 'classnames';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import useConsolePathStore from '@/visualiser-debugger/Store/consolePathStore';
import CustomCaret from './CustomCaret';
import { runCommand } from './runCommand';

type ConsoleProp = {
  scrollToBottom: () => void;
};

const Console = ({ scrollToBottom }: ConsoleProp) => {
  const prefix = useConsolePathStore((state) => state.prefix);
  const [input, setInput] = useState(prefix);
  const inputElement = useRef<HTMLInputElement>(null);

  const consoleChunks = useGlobalStore((state) => state.consoleChunks);
  const isSessionActive = useFrontendStateStore((state) => state.isActive);

  useEffect(() => {
    setInput(isSessionActive ? '' : prefix);
  }, [isSessionActive, prefix]);

  const handleInput = async (currInput: string) => {
    if (isSessionActive) {
      setInput(currInput);
      return;
    }

    // Ensure structs.sh prefix can't be deleted
    if (currInput.startsWith(prefix)) {
      setInput(currInput);
    }
  };

  const handleEnter = () => {
    if (isSessionActive) {
      setInput('');
      return;
    }

    runCommand(input.slice(prefix.length));
    // The command may have changed the working folder.
    setInput(useConsolePathStore.getState().prefix);
  };

  const focus = () => {
    inputElement.current?.focus();
  };

  const output = consoleChunks.join('');
  const lines = output.split('\n').filter((line) => line !== '');
  // Such as a prompt: the input is drawn right after it, as in a terminal.
  const lastLineIsUnfinished = output !== '' && !output.endsWith('\n');

  return (
    <div
      className={classNames(styles.console, { [styles.inputAfterOutput]: lastLineIsUnfinished })}
      onClick={focus}
      onKeyUp={(e) => {
        if (e.key === 'Space') {
          e.preventDefault();
          focus();
        }
      }}
      role="button"
      tabIndex={0}
    >
      <div className={styles.output}>
        {lines.map((line, index) => (
          <div key={`${line}-${index}`}>{line}</div>
        ))}
      </div>
      <div className={styles.inputContainer}>
        <CustomCaret
          input={input}
          handleInput={handleInput}
          onEnter={handleEnter}
          scrollToBottom={scrollToBottom}
          inputRef={inputElement}
        />
      </div>
    </div>
  );
};

export default Console;
