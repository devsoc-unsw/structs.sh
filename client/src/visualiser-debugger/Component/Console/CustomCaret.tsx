import useCursor from './useCursor';
import styles from '../../../styles/CustomCaret.module.css';

type CustomCaretProps = {
  input: string;
  handleInput: (currInput: string) => void;
  clearInput: () => void;
  scrollToBottom: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
};

const CustomCaret = ({
  input,
  handleInput,
  clearInput,
  scrollToBottom,
  inputRef,
}: CustomCaretProps) => {
  const { handleOnBlur, handleKeyDown, cursorPosition, paused } = useCursor(
    input,
    inputRef,
    clearInput,
    scrollToBottom
  );

  const [beforeCursor, inCursor, afterCursor] = [
    input.slice(0, cursorPosition),
    input.charAt(cursorPosition),
    input.slice(cursorPosition + 1),
  ];

  return (
    <div>
      {}
      <div className={`${styles.inputMirror} ${paused ? styles.paused : styles.blink}`}>
        {beforeCursor}
        <span data-cursorChar={inCursor}>{inCursor}</span>
        {afterCursor}
      </div>
      <input
        ref={inputRef}
        className={styles.inputHidden}
        onKeyDown={handleKeyDown}
        onChange={(e) => handleInput(e.target.value)}
        onBlur={handleOnBlur}
        value={input}
      />
    </div>
  );
};

export default CustomCaret;
