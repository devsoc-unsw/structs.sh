// Keys for the debugger console's input (2b.3). Bombadil's PressKey has no
// modifiers, so Ctrl+D and Ctrl+C are keydowns dispatched on the input,
// which React hears. Used by consoleKeys.ts and the shell spec (2c.2).
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import { CONSOLE_INPUT, CUSTOM_ACTIONS } from './editorExtractor.ts';

const consoleInput = (doc: Document): HTMLInputElement | null => doc.querySelector<HTMLInputElement>(CONSOLE_INPUT);

/** A keydown on the console's input, as useCursor.ts listens for it. */
export function keyDown(doc: Document, key: string, ctrlKey: boolean): void {
  consoleInput(doc)?.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true }));
}

/** Ctrl+D (end of input) or Ctrl+C (stop the program, or drop a running compile). */
export const sendKey = registerCustomAction(CUSTOM_ACTIONS.sendKey, async (doc: Document, _win: Window, key: string) => {
  keyDown(doc, key, true);
});
