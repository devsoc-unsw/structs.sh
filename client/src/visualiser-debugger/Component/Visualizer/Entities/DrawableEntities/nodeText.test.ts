import { describe, expect, it } from 'vitest';
import { fitNodeText } from './nodeText';

// A node's value is white text in a black circle. The user saw 999999 as 9999
// in the light theme: the text was always 38 high, so its ends were outside the
// circle, white on white.
//
// How wide the text really is depends on the browser's font, so the e2e test
// in linked-list.spec.ts measures that. These tests cover what is written.
const RADIUS = 50;
const textOf = (label: string) => fitNodeText(label, RADIUS).text;
const sizeOf = (label: string) => fitNodeText(label, RADIUS).fontSize;

describe('fitNodeText', () => {
  it.each(['7', '-5', '999', '-99', '??'])(
    'leaves the short text %s as it was: 38 high',
    (label) => {
      expect(fitNodeText(label, RADIUS), `${label} in a circle of radius ${RADIUS}`).toEqual({
        text: label,
        fontSize: 38,
        onHover: null,
      });
    }
  );

  it.each(['1000', '-1000', '999999', '5123456', '65716', '2147483647', '-2147483648', '0x102a0'])(
    'writes %s in full, in smaller text',
    (label) => {
      expect(textOf(label), `text for ${label}: every int and address is written in full`).toBe(
        label
      );
      expect(
        sizeOf(label),
        `font size for ${label}: below 38, or its ends are cut off`
      ).toBeLessThan(38);
    }
  );

  it('never writes a longer number in larger text', () => {
    const sizes = ['1', '12', '123', '1234', '12345', '123456', '1234567', '12345678901'].map(
      sizeOf
    );
    expect(sizes, 'font sizes for 1 to 7 and 11 digits').toEqual([...sizes].sort((a, b) => b - a));
  });

  it('scales with the circle', () => {
    expect(fitNodeText('123456', 100).fontSize, '123456 in a circle twice as wide').toBeCloseTo(
      Math.min(38, 2 * sizeOf('123456'))
    );
  });

  it.each([
    ['a float set to 3.14', '3.140000104904175', '3.14'],
    ['a float set to 0.1', '0.10000000149011612', '0.1'],
    ['a double set to 1.0 / 3', '0.3333333333333333', '0.333333'],
    ['a negative one', '-0.3333333333333333', '-0.33333'],
    ['a large double keeps its exponent', '1.2345678901234567e+100', '1.2e+100'],
    ['a tiny one too', '-1.2345678901234567e-7', '-1.23e-7'],
    ['a whole one longer than any int', '123456789012345', '1.23e+14'],
    ['the largest double', '1.7976931348623157e+308', '1.8e+308'],
    ['the lowest double', '-1.7976931348623157e+308', '-2e+308'],
  ])('rounds a long decimal to 8 characters: %s', (_, label, text) => {
    expect(textOf(label), `text for ${label}`).toBe(text);
  });

  it.each([
    ['a char array', '"hello, world, it is me"'],
    ['an array', '1,2,3,4,5,6,7,8,9,10'],
    ['wide letters', '"WWWWWWWWWW"'],
  ])('shortens any other long text with an ellipsis: %s', (_, label) => {
    const text = textOf(label);
    expect(text, `text for ${label}: the start of it, then an ellipsis`).toMatch(/^.{4,}…$/);
    expect(label.startsWith(text.slice(0, -1)), `text for ${label}: ${text} starts like it`).toBe(
      true
    );
  });

  it('is quick for a very long text, such as that of a struct cell[30][30]', () => {
    const label = Array(30 * 30)
      .fill('[object Object]')
      .join(',');
    const start = performance.now();
    expect(textOf(label), 'text for 900 objects').toBe('[objec…');
    expect(performance.now() - start, 'ms to shorten 900 objects').toBeLessThan(500);
  }, 20_000);

  it('writes no text smaller than that of the longest int', () => {
    ['"WWWWWWWWWWWWW"', '0.10000000149011612', '1,2,3,4,5,6,7,8,9,10,11,12'].forEach((label) => {
      expect(sizeOf(label), `font size for ${label}`).toBeGreaterThan(sizeOf('-2147483648'));
    });
  });

  it('gives the full value for hovering when the text is shortened or smaller than usual', () => {
    [
      '1000',
      '-2147483648',
      '0.3333333333333333',
      '"hello, world, it is me"',
      '0.9999999999', // written as 1, in text of the usual size
      '0.10000000149011612',
    ].forEach((label) => {
      expect(fitNodeText(label, RADIUS).onHover, `full value for ${label}`).toBe(label);
    });
  });
});
