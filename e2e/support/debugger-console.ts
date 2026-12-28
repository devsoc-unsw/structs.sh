import type { DebuggerPage } from './debugger-page';

/** One line of the console as it is drawn, and the y of its top in the viewport. */
export type DrawnRow = { text: string; top: number };

/**
 * The console as a user sees it, row by row: the output, the text being typed
 * and the cursor, put together from where each character is drawn and not from
 * the element that holds it. A line that wraps is several rows.
 *
 * `▮` marks the cursor's left edge. Text or a cursor more than 2px away from
 * where the row's text before it ends (or from the console's left edge, at the
 * start of a row) has the distance before it, such as `[24px gap]`; a negative
 * one overlaps. A row's worth of empty space between two rows is an empty row.
 */
export async function drawnConsole({ console }: DebuggerPage): Promise<DrawnRow[]> {
  return console.evaluate((el) => {
    type Mark = { char: string; left: number; right: number; top: number; middle: number };
    const [output, typing] = el.children;
    const marks: Mark[] = [];
    let height = 0;
    for (const part of [output, typing]) {
      const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const chars = node.textContent ?? '';
        for (let i = 0; i < chars.length; i++) {
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const box = range.getBoundingClientRect();
          if (box.height === 0) continue; // a newline, or not drawn
          height = box.height;
          marks.push({ char: chars[i], left: box.left, right: box.right, top: box.top, middle: box.top + height / 2 });
        }
      }
    }
    // The cursor's block is drawn from the span's top left corner. With nothing on its line the span has no height.
    const cursor = typing.querySelector('span')!.getBoundingClientRect();
    marks.push({ char: '▮', left: cursor.left, right: cursor.left, top: cursor.top, middle: cursor.top + height / 2 });

    const rows: Mark[][] = [];
    for (const mark of marks.sort((a, b) => a.middle - b.middle)) {
      const row = rows.at(-1);
      if (row && mark.middle - row[0].middle < height / 2) row.push(mark);
      else rows.push([mark]);
    }

    const leftEdge = el.getBoundingClientRect().left + el.clientLeft + parseFloat(getComputedStyle(el).paddingLeft);
    const drawn: { text: string; top: number }[] = [];
    rows.forEach((row, index) => {
      const emptyRows = index === 0 ? 0 : Math.round((row[0].middle - rows[index - 1][0].middle) / height) - 1;
      for (let i = 0; i < emptyRows; i++) drawn.push({ text: '', top: row[0].top - (emptyRows - i) * height });
      // A cursor on a character comes before it.
      const place = (mark: Mark) => (mark.char === '▮' ? mark.left - 1 : mark.left);
      let end = leftEdge;
      let text = '';
      for (const mark of row.sort((a, b) => place(a) - place(b))) {
        const gap = mark.left - end;
        text += Math.abs(gap) > 2 ? `[${Math.round(gap)}px gap]${mark.char}` : mark.char;
        if (mark.char !== '▮') end = mark.right;
      }
      drawn.push({ text, top: row[0].top });
    });
    return drawn;
  });
}

/** How many pixels the console can be scrolled sideways: 0 when everything in it fits. */
export async function consoleSidewaysScroll({ console }: DebuggerPage): Promise<number> {
  return console.evaluate((el) => el.scrollWidth - el.clientWidth);
}

/**
 * The line being typed with `▮` for the cursor: as the console's `<input>` holds it, and as the console draws it.
 * `selection` describes the text selected in the input, '' for none.
 */
export type TypingLine = { held: string; drawn: string; selection: string };

/** How many frames the page may take to draw the cursor where the caret is. */
const MAX_FRAMES = 30;

/**
 * The console's line being typed, twice: as its `<input>` really holds it (`▮`
 * at its caret, which is the moving end of a selection: its start if it was
 * made backward, else its end) and as the console draws it
 * (see drawnConsole). For a line of its own, not one that goes on after a
 * program's prompt. Read again on each frame until `isRight`, or MAX_FRAMES.
 */
export async function typingLine(
  debuggerPage: DebuggerPage,
  isRight: (line: TypingLine) => boolean,
): Promise<TypingLine> {
  const input = debuggerPage.console.locator('input');
  for (let frame = 0; ; frame++) {
    const { held, selection } = await input.evaluate((el: HTMLInputElement) => {
      const { value, selectionDirection } = el;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? start;
      const caret = selectionDirection === 'backward' ? start : end;
      return {
        held: `${value.slice(0, caret)}▮${value.slice(caret)}`,
        selection: end > start ? `"${value.slice(start, end)}" selected, direction ${selectionDirection}` : '',
      };
    });
    const rows = await drawnConsole(debuggerPage);
    const line = { held, selection, drawn: rows.find((row) => row.text.includes('▮'))!.text };
    if (isRight(line) || frame === MAX_FRAMES) return line;
    await input.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  }
}
