// The theme of /crumbs and / (3a.6), as a pure reducer for headerExtractor.ts.
// The watch is unknown until the page shows a theme (with nothing saved it is
// the system's, so it is never assumed), then known: the theme the page must
// show, and whether a click chose it (then it is saved). A click on the
// toggle turns it over. themeDifference compares the watch with the page:
// the root's data-theme, the toggle, what is saved, the colours of the page,
// its heading, each stage and the About tooltip, and no shape left in the
// other theme's colours. The colours are written out here by hand, never
// imported from client/, so a change there is caught. Unit tested in Node.

export type Theme = 'light' | 'dark';
/** chosen: a click saved it. */
export type ThemeWatch = { status: 'unknown' } | { status: 'known'; theme: Theme; chosen: boolean };
export type ThemeEvent =
  /** What the root's data-theme says this state. */
  | { type: 'seen'; theme: string | null }
  /** The toggle was clicked. */
  | { type: 'clicked' };
/** What the page shows of its theme; stages: one background each; null or empty where the path has none. */
export type SeenTheme = {
  page: string | null;
  pressed: string | null;
  /** What the toggle draws: the sun in light, the moon in dark. */
  icon: string | null;
  saved: string | null;
  switching: boolean;
  background: string;
  text: string;
  heading: string | null;
  stages: string[];
  tip: string | null;
  /** The colours of the open About tooltip's plain and bold text. */
  tipText: string[];
  tipBold: string[];
  stale: string[];
};

export const UNKNOWN: ThemeWatch = { status: 'unknown' };
export const THEMES: readonly Theme[] = ['light', 'dark'];
export const isTheme = (value: string | null): value is Theme => value === 'light' || value === 'dark';
export const otherTheme = (theme: Theme): Theme => (theme === 'light' ? 'dark' : 'light');

/** The colours of the page in each theme (computed styles). */
export const PAGE_COLOURS: Readonly<Record<Theme, { background: string; text: string; stage: string; tip: string; tipText: string }>> = {
  light: { background: 'rgb(227, 233, 247)', text: 'rgb(31, 29, 92)', stage: 'rgb(255, 255, 255)', tip: 'rgb(255, 255, 255)', tipText: 'rgb(91, 90, 140)' },
  dark: { background: 'rgb(16, 14, 43)', text: 'rgb(238, 240, 255)', stage: 'rgb(23, 21, 56)', tip: 'rgb(23, 21, 56)', tipText: 'rgb(182, 185, 228)' },
};

/** The page's background on /: in light it is not the one of /crumbs. */
export const HOME_BACKGROUND: Readonly<Record<Theme, string>> = { light: 'rgb(237, 241, 250)', dark: 'rgb(16, 14, 43)' };

/**
 * The fills and strokes of the drawings in each theme, in pairs: ink, accent,
 * node fill, pointer, danger and compare. `none`, transparent and black are
 * the same in both.
 */
export const SHAPE_COLOURS: Readonly<Record<Theme, readonly string[]>> = {
  light: ['rgb(35, 34, 94)', 'rgb(43, 101, 166)', 'rgb(255, 255, 255)', 'rgb(18, 122, 156)', 'rgb(197, 58, 58)', 'rgb(148, 102, 41)'],
  dark: ['rgb(236, 238, 255)', 'rgb(91, 141, 184)', 'rgb(27, 27, 66)', 'rgb(143, 193, 222)', 'rgb(255, 122, 122)', 'rgb(221, 187, 138)'],
};

/** A colour's channels (red, green, blue, alpha), from rgb(), rgba() or #hex; null when it is none of them. */
export function channelsOf(colour: string): number[] | null {
  const text = colour.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)?.[1];
  if (hex !== undefined) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).concat(1);
  }
  const parts = /^rgba?\(([^)]*)\)$/.exec(text)?.[1].split(/[\s,/]+/).filter((part) => part !== '').map(Number);
  if (parts === undefined || (parts.length !== 3 && parts.length !== 4) || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.length === 3 ? [...parts, 1] : parts;
}

/** Whether two colours are the same within `slack` per channel (alpha within a hundredth). */
export function near(a: string, b: string, slack: number): boolean {
  if (a.trim() === b.trim()) return true;
  const x = channelsOf(a);
  const y = channelsOf(b);
  if (x === null || y === null) return false;
  return x.every((value, i) => Math.abs(value - y[i]) <= (i === 3 ? 0.01 : slack));
}
const same = (a: string, b: string): boolean => near(a, b, 0);

export function themeTransition(state: ThemeWatch, event: ThemeEvent): ThemeWatch {
  switch (event.type) {
    case 'seen':
      return state.status === 'unknown' && isTheme(event.theme) ? { status: 'known', theme: event.theme, chosen: false } : state;
    case 'clicked':
      return state.status === 'known' ? { status: 'known', theme: otherTheme(state.theme), chosen: true } : state;
    default:
      return event satisfies never;
  }
}

/** Fills and strokes that are only the other theme's: what a stage that was not redrawn shows. Each once. */
export function staleColours(theme: Theme, colours: readonly string[]): string[] {
  const own = SHAPE_COLOURS[theme];
  const other = SHAPE_COLOURS[otherTheme(theme)];
  const stale: string[] = [];
  for (const colour of colours) {
    const old = other.some((c) => same(c, colour)) && !own.some((c) => same(c, colour));
    if (old && !stale.some((c) => same(c, colour))) stale.push(colour);
  }
  return stale;
}

const quote = (value: string | null): string => (value === null ? 'nothing' : JSON.stringify(value));
/** Words for a colour that should be `wanted`, or null when it is. */
const colourWrong = (what: string, seen: string, wanted: string): string | null =>
  same(seen, wanted) ? null : `${what} is ${seen}, not ${wanted}`;

/**
 * Null when the page shows the watch's theme, else the first difference in
 * words (the value wanted and the value seen). `home`: the page is /, whose
 * light background is its own.
 */
export function themeDifference(watch: ThemeWatch, seen: SeenTheme, home = false): string | null {
  if (watch.status === 'unknown') return isTheme(seen.page) || seen.page === null ? null : `data-theme is ${quote(seen.page)}, not light or dark`;
  const { theme } = watch;
  if (seen.page !== theme) return `data-theme is ${quote(seen.page)}, not "${theme}"`;
  const pressed = theme === 'dark' ? 'true' : 'false';
  if (seen.pressed !== pressed) return `the Dark mode toggle's aria-pressed is ${quote(seen.pressed)}, not "${pressed}"`;
  const icon = theme === 'dark' ? 'moon' : 'sun';
  if (seen.icon !== icon) return `the Dark mode toggle shows ${quote(seen.icon)}, not "${icon}"`;
  if (seen.saved !== theme && (watch.chosen || seen.saved !== null)) return `the saved theme is ${quote(seen.saved)}, not "${theme}"`;
  if (seen.switching) return `the page is still switching to ${theme} (data-theme-switching)`;
  const colours = PAGE_COLOURS[theme];
  const checks = [
    colourWrong(`the ${theme} page's background`, seen.background, home ? HOME_BACKGROUND[theme] : colours.background),
    colourWrong(`the ${theme} page's text`, seen.text, colours.text),
    seen.heading === null ? null : colourWrong(`the ${theme} page's heading`, seen.heading, colours.text),
    ...seen.stages.map((stage, i) => colourWrong(`the ${theme} background of stage ${i + 1}`, stage, colours.stage)),
    seen.tip === null ? null : colourWrong(`the ${theme} About tooltip's background`, seen.tip, colours.tip),
    ...seen.tipText.map((colour) => colourWrong(`the ${theme} About tooltip's text`, colour, colours.tipText)),
    ...seen.tipBold.map((colour) => colourWrong(`the ${theme} About tooltip's bold letters`, colour, colours.text)),
  ];
  const first = checks.find((check) => check !== null);
  if (first !== undefined) return first;
  return seen.stale.length > 0 ? `a stage in ${theme} still shows ${otherTheme(theme)} colours: ${seen.stale.join(', ')}` : null;
}
