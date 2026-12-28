/** The font size of a value short enough for it, up to three digits. */
const FULL_SIZE = 38;
/** How much of the circle's width the text may take. */
const FILL = 0.92;

/** Widths in ems of the bold text, as wide as in the widest of the fonts browsers fall back on. */
const DIGIT = 0.7;
const WIDE = 1.1;
const widthOf = (text: string): number =>
  [...text].reduce((width, char) => width + (/[A-Zmw%@&#…]/.test(char) ? WIDE : DIGIT), 0);

/** Other text than an int or an address is shortened to this, as smaller text is hard to read. */
const MOST = 8 * DIGIT + 1e-9;
const fits = (text: string): boolean => widthOf(text) <= MOST;

/** A decimal rounded to as many digits as fit, with an exponent if need be; undefined for any other text. */
function roundToFit(label: string): string | undefined {
  const value = Number(label);
  if (!Number.isFinite(value)) return undefined;
  for (let digits = 17; digits > 0; digits -= 1) {
    const plain = String(Number(value.toPrecision(digits)));
    // Not made from the rounded number, as the largest doubles round up to Infinity.
    const withExponent = value.toExponential(digits - 1).replace(/\.?0+e/, 'e');
    const text = [plain, withExponent].find(
      (option) => !option.includes('Infinity') && fits(option)
    );
    if (text !== undefined) return text;
  }
  return undefined;
}

/** The start of a text too long to fit. Looks at no more than could fit, as an array's text can be huge. */
function cutToFit(text: string): string {
  const chars = [...text.slice(0, 16)];
  while (chars.length > 0 && !fits(`${chars.join('')}…`)) chars.pop();
  return `${chars.join('')}…`;
}

function shorten(label: string): string {
  if (fits(label) || /^(-?\d{1,10}|0x[0-9a-f]+)$/.test(label)) return label;
  return roundToFit(label) ?? cutToFit(label);
}

/**
 * What to write in a node's circle for its value, and how large, so that none
 * of it is outside the circle. An int or an address is written in full; a
 * longer decimal is rounded, and any other longer text ends in an ellipsis.
 * `onHover` is the full value, for text that is shortened or smaller than usual.
 */
export function fitNodeText(
  label: string,
  radius: number
): { text: string; fontSize: number; onHover: string | null } {
  const text = shorten(label);
  const fontSize = Math.min(FULL_SIZE, (2 * radius * FILL) / widthOf(text));
  return { text, fontSize, onHover: fontSize < FULL_SIZE || text !== label ? label : null };
}
