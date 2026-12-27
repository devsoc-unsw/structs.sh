// Helpers shared by the unit tests of the header on /crumbs (3a.6): the
// colours the client was measured to use in each theme, written out by hand
// from the contract, never from bombadil/crumbs or client/.

/** A computed colour as Chromium writes it. */
export const rgb = (r, g, b) => `rgb(${r}, ${g}, ${b})`;

/** Page background, text (also the h1's), stage background the About tooltip's background and its plain text (its bold letters have the page's). */
export const PAGE = {
  light: { background: rgb(227, 233, 247), text: rgb(31, 29, 92), stage: rgb(255, 255, 255), tip: rgb(255, 255, 255), tipText: rgb(91, 90, 140) },
  dark: { background: rgb(16, 14, 43), text: rgb(238, 240, 255), stage: rgb(23, 21, 56), tip: rgb(23, 21, 56), tipText: rgb(182, 185, 228) },
};

/** Fills and strokes of the drawn shapes, light -> dark. */
export const INK = { light: rgb(35, 34, 94), dark: rgb(236, 238, 255) };
export const ACCENT = { light: rgb(43, 101, 166), dark: rgb(91, 141, 184) };
export const NODE = { light: rgb(255, 255, 255), dark: rgb(27, 27, 66) };
export const POINTER = { light: rgb(18, 122, 156), dark: rgb(143, 193, 222) };
export const DANGER = { light: rgb(197, 58, 58), dark: rgb(255, 122, 122) };
export const COMPARE = { light: rgb(148, 102, 41), dark: rgb(221, 187, 138) };
export const PAIRS = { ink: INK, accent: ACCENT, node: NODE, pointer: POINTER, danger: DANGER, compare: COMPARE };

/** Colours that stay in both themes. */
export const NONE = 'none';
export const CLEAR = 'rgba(0, 0, 0, 0)';
export const BLACK = rgb(0, 0, 0);

/**
 * Halfway from ink to accent, worked out by hand for each theme: a colour on
 * its way in the middle of a step, in the same proportion in both themes, and
 * in neither column.
 *   light: (35+43)/2, (34+101)/2, (94+166)/2 = 39, 67.5, 130
 *   dark: (236+91)/2, (238+141)/2, (255+184)/2 = 163.5, 189.5, 219.5
 */
export const MID = { light: rgb(39, 68, 130), dark: rgb(164, 190, 220) };

export const other = (theme) => (theme === 'light' ? 'dark' : 'light');
