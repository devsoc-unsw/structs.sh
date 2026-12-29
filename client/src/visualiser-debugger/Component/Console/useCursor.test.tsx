// @vitest-environment jsdom
import '@/test/setup';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRef } from 'react';
import styles from '../../../styles/CustomCaret.module.css';
import CustomCaret from './CustomCaret';
import { blinkTransition, INITIAL_BLINK, type BlinkEvent, type BlinkState } from './useCursor';

const CaretFixture = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <CustomCaret
      input="ls"
      handleInput={() => {}}
      onEnter={() => {}}
      scrollToBottom={() => {}}
      inputRef={inputRef}
    />
  );
};

const mirror = () => {
  const input = screen.getByRole('textbox');
  const el = input.previousElementSibling;
  if (!el) throw new Error('test setup: CustomCaret should render its mirror element before input');
  return el;
};

describe('blinkTransition: pure state machine', () => {
  it('handles every event across blurred, blinking and paused without mutating frozen inputs', () => {
    const frozen = <T extends BlinkState | BlinkEvent>(value: T): T => Object.freeze(value);
    expect(
      blinkTransition(frozen(INITIAL_BLINK), frozen({ type: 'focus' })),
      'blurred + focus -> blinking'
    ).toEqual({ status: 'blinking' });
    expect(
      blinkTransition(frozen({ status: 'blinking' }), frozen({ type: 'blur' })),
      'blinking + blur -> blurred'
    ).toEqual({ status: 'blurred' });
    expect(
      blinkTransition(frozen({ status: 'blinking' }), frozen({ type: 'keyDown', requestId: 1 })),
      'blinking + keyDown(1) -> paused(1)'
    ).toEqual({ status: 'paused', requestId: 1 });
    expect(
      blinkTransition(
        frozen({ status: 'paused', requestId: 2 }),
        frozen({ type: 'timeout', requestId: 1 })
      ),
      'paused(2) + stale timeout(1) -> stays paused(2)'
    ).toEqual({ status: 'paused', requestId: 2 });
    expect(
      blinkTransition(
        frozen({ status: 'paused', requestId: 2 }),
        frozen({ type: 'timeout', requestId: 2 })
      ),
      'paused(2) + matching timeout(2) -> blinking'
    ).toEqual({ status: 'blinking' });
    expect(
      blinkTransition(frozen({ status: 'blurred' }), frozen({ type: 'timeout', requestId: 2 })),
      'blurred + timeout(2) -> stays blurred'
    ).toEqual({ status: 'blurred' });
    expect(
      blinkTransition(frozen({ status: 'blinking' }), frozen({ type: 'timeout', requestId: 2 })),
      'blinking + timeout(2) -> stays blinking'
    ).toEqual({ status: 'blinking' });
  });
});

describe('CustomCaret blink timer', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('clears the pending blink timer on unmount so nothing fires after the console closes', () => {
    vi.useFakeTimers();
    const { unmount } = render(<CaretFixture />);
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'a' });
    expect(
      vi.getTimerCount(),
      'after pressing "a" in focused CustomCaret: pending blink timer count before unmount'
    ).toBe(1);

    unmount();

    expect(
      vi.getTimerCount(),
      'after unmounting CustomCaret with a pending blink-pause timer: remaining timers should be 0'
    ).toBe(0);
  });

  it('replaces the previous timer on rapid keystrokes instead of firing early', () => {
    vi.useFakeTimers();
    render(<CaretFixture />);
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'a' });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    fireEvent.keyDown(input, { key: 'b' });
    expect(
      vi.getTimerCount(),
      'after pressing "a", waiting 300ms, then pressing "b": only the latest timer should remain'
    ).toBe(1);

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(
      mirror().classList.contains(styles.paused),
      '300ms after the second keystroke (600ms after the first): caret should still be paused'
    ).toBe(true);

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(
      mirror().classList.contains(styles.blink),
      '500ms after the second keystroke: caret should resume blinking'
    ).toBe(true);
  });

  it('cancels the timer on blur and resumes blinking on refocus without another keypress', () => {
    vi.useFakeTimers();
    render(<CaretFixture />);
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'a' });
    fireEvent.blur(input);

    expect(
      vi.getTimerCount(),
      'after typing "a" then blurring CustomCaret: pending blink timer should be cleared'
    ).toBe(0);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(
      mirror().classList.contains(styles.paused),
      '600ms after blurring following a keystroke: caret should stay paused while blurred'
    ).toBe(true);

    fireEvent.focus(input);
    expect(
      mirror().classList.contains(styles.blink),
      'after refocusing CustomCaret with no keypress: caret should immediately blink again'
    ).toBe(true);
  });
});
