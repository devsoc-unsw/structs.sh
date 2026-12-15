/**
 * How the sorting visualiser's drawing (#visualiser-canvas) is read: its bars, their numbers and colours, and
 * the pointers under them, and how a reading is written out for assertions. Only this file knows how the
 * drawing is built: each bar is a <rect> followed by the <text> of its value, its left edge at x = 70 + 60 ×
 * place in the drawing's own units, resting on the line y = 220, √(90 × |value|) × 2.2 high (getBarHeight
 * with the app's sortBarScale, measured from today's build), with its number centred 10 below that; merge
 * sort's second row is lower. A pointer is a <polygon> centred under the place it points at, its top at
 * y = 245. Bars, numbers and pointers drawn at opacity 0, with fill-opacity 0, with no fill, or with a fill
 * whose alpha is 0 are hidden and left out, and so is a number with no size. SortingDrawing (sorting-drawing.ts)
 * runs it on the page.
 */

/**
 * The colour roles a sorting bar or pointer is drawn in, named after the canvas theme's tokens
 * (client/src/visualiser/canvasThemes.ts): `plain` is the theme's ink, which every bar rests in.
 */
export type ColourRole = 'plain' | 'accent' | 'compare' | 'pointer' | 'danger';

/** Each theme's colour for each role, as getComputedStyle reports it. */
const PALETTES: Record<'light' | 'dark', Record<ColourRole, string>> = {
  light: {
    plain: 'rgb(35, 34, 94)',
    accent: 'rgb(43, 101, 166)',
    compare: 'rgb(148, 102, 41)',
    pointer: 'rgb(18, 122, 156)',
    danger: 'rgb(197, 58, 58)',
  },
  dark: {
    plain: 'rgb(236, 238, 255)',
    accent: 'rgb(91, 141, 184)',
    compare: 'rgb(221, 187, 138)',
    pointer: 'rgb(143, 193, 222)',
    danger: 'rgb(255, 122, 122)',
  },
};

/** The role a computed colour stands for in either theme, or the colour itself when it is none of them. */
export const ROLE_OF: Record<string, string> = Object.fromEntries(
  Object.values(PALETTES).flatMap((palette) => Object.entries(palette).map(([role, colour]) => [colour, role])),
);

/** Where a number is drawn: the place it is centred under, and its row (`above` is higher than the top row's numbers). */
export interface NumberPlace {
  slot: number;
  row: 'above' | 'top' | 'second';
}

/** Where a bar's own number is drawn, judged against the bar. */
export interface BarNumber extends NumberPlace {
  /**
   * Whether the number is where today's build draws it: centred across the bar, with its centre 10 below the
   * bar's base (9.7 to 10 measured), each to within 1 unit of the drawing.
   */
  under: boolean;
  /** How far the number's centre is from that spot, across and down, rounded. */
  dx: number;
  dy: number;
}

/** One bar as a user sees it. */
export interface SortingBar {
  /** The value its number shows; NaN when the bar has no number element after it. */
  value: number;
  /** Which place in the row the bar stands in, 0 for the leftmost place. */
  slot: number;
  /** Which row the bar stands in: `second` is the row merge sort moves bars down to. */
  row: 'top' | 'second';
  /** The bar's colour role (or the raw colour if it matches no role). */
  colour: string;
  /** The colour role of the number under the bar. */
  label: string;
  /** Where the bar's own number is drawn; null when the number is hidden. */
  number: BarNumber | null;
  /** The bar's drawn height, rounded, when it isn't the height today's build gives its value; otherwise null. */
  wrongHeight: number | null;
  /**
   * How far the bar's base is from its row's base, rounded, when it is more than 1 unit off; otherwise null.
   * Today's build rests the top row on y = 220, and merge sort's second row lower by the tallest bar's
   * height plus 42, rounded up (mergeSort in client/src/visualiser-src/sorting-visualiser/algorithms/merge.ts).
   */
  offBase: number | null;
  /**
   * The bar's width and left edge when either isn't where today's build draws them (50 wide, left edge at
   * 70 + 60 × place, each to within 1 unit), as `width <w>` and `across <±n>`; otherwise null.
   */
  shape: string | null;
  /** `greyed` when the bar is faded out, as quick sort does to the bars outside the range it works on. */
  strength: 'full' | 'greyed';
  /**
   * The bar's and its number's opacity, as `opacity <bar>/<number>`, when they aren't today's: 1 and 1, or
   * for a greyed bar 0.28 and 0.78 (quick sort's DIMMED_BAR_OPACITY and DIMMED_LABEL_OPACITY), each to within
   * 0.02; otherwise null.
   */
  fade: string | null;
}

/** A number drawn with no visible bar of its own. */
export interface LooseNumber extends NumberPlace {
  value: number;
  colour: string;
}

/** A pointer triangle under the row: its colour role and the place it sits under (-1 is left of the first place). */
export interface SortingPointer {
  colour: string;
  slot: number;
  /**
   * How far the pointer's top is below where today's build draws it, rounded: under the numbers, 15 below
   * the top row's number centres (245 in the drawing, measured on quick sort). null when it is there, to within 1 unit.
   */
  moved: number | null;
  /**
   * The pointer's size and centre when either isn't where today's build draws them (10 wide and 15 high,
   * centred at 95 + 60 × place, each to within 1 unit), as `size <w>x<h>` and `across <±n>`, and its opacity
   * as `opacity <o>` when it isn't 1 (to within 0.02); otherwise null.
   */
  shape: string | null;
}

export interface SortingView {
  bars: SortingBar[];
  /** Visible numbers whose bar is hidden or missing. Today's build draws none. */
  loose: LooseNumber[];
  /** The visible pointers, in the order they are drawn (quick sort draws `i` first, then `j`). */
  pointers: SortingPointer[];
}

/**
 * A view written out for assertions. Each row lists its places left to right, `·` for an empty place.
 * A bar is its value, with its colour role in brackets unless plain, then `label <role>` when the
 * number under it is in another colour, and `grey` when faded: `30`, `30[accent]`, `10[accent label plain grey]`.
 * A bar whose number is hidden is marked `no number`. One whose number is in another place is marked
 * `number <row> <place>`, where the number is: `10[accent number top 0]`; one whose number is in its own
 * place but not where today's build puts it, `number moved <across>,<down>`: `10[number moved 0,+4]`. A bar
 * whose height doesn't match its value is marked `height <drawn height>`: `30[height 0]`; one off its row's
 * base, `base <±n>`; one not 50 wide or not at its place across, `width <w>` and `across <±n>`; one whose
 * bar or number isn't at today's opacity, `opacity <bar>/<number>`. A number with no
 * visible bar is `(<value>)` in its row, with its colour and `above` when it sits higher than the top row's
 * numbers. A bar with no number element at all is `?[no number]`.
 * `below` is merge sort's second row ('' when nothing is there). `pointers` is `<colour>@<place>` in drawing order,
 * with `[moved <down>]` after a pointer not at today's height under the numbers: `pointer@2[moved -20]` is 20 too high,
 * and `size <w>x<h>` or `across <±n>` for one not 10 by 15 or not centred under its place: `pointer@2[size 10x0]`.
 */
export interface DescribedView {
  top: string;
  below: string;
  pointers: string;
}

/** Runs in Node and, added by stepToTheEnd, inside the page, so it uses nothing outside itself. */
export const describeBar = (bar: SortingBar): string => {
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
  const number = bar.number;
  const misplaced = number && !number.under ? [number.slot === bar.slot && number.row === bar.row ? `number moved ${signed(number.dx)},${signed(number.dy)}` : `number ${number.row} ${number.slot}`] : [];
  const marks = [
    ...(bar.colour === 'plain' ? [] : [bar.colour]),
    ...(number && bar.label !== bar.colour ? [`label ${bar.label}`] : []),
    ...(number ? [] : ['no number']),
    ...misplaced,
    ...(bar.wrongHeight === null ? [] : [`height ${bar.wrongHeight}`]),
    ...(bar.offBase === null ? [] : [`base ${signed(bar.offBase)}`]),
    ...(bar.shape === null ? [] : [bar.shape]),
    ...(bar.strength === 'greyed' ? ['grey'] : []),
    ...(bar.fade === null ? [] : [bar.fade]),
  ];
  const value = Number.isNaN(bar.value) ? '?' : String(bar.value);
  return marks.length ? `${value}[${marks.join(' ')}]` : value;
};

/** Runs in Node and, added by stepToTheEnd, inside the page, so it uses nothing outside itself. */
export const describeLoose = (number: LooseNumber): string =>
  `(${[number.value, ...(number.colour === 'plain' ? [] : [number.colour]), ...(number.row === 'above' ? ['above'] : [])].join(' ')})`;

/** Runs in Node and, added by stepToTheEnd, inside the page, so it uses nothing outside itself. */
export const describePointer = (pointer: SortingPointer): string =>
  `${pointer.colour}@${pointer.slot}${pointer.moved === null && pointer.shape === null ? '' : `[${[...(pointer.moved === null ? [] : [`moved ${pointer.moved > 0 ? '+' : ''}${pointer.moved}`]), ...(pointer.shape === null ? [] : [pointer.shape])].join(' ')}]`}`;

const describeRow = (cells: { slot: number; text: string }[], places: number): string => {
  const at = new Map<number, string[]>();
  for (const cell of cells) at.set(cell.slot, [...(at.get(cell.slot) ?? []), cell.text]);
  const last = Math.max(places - 1, ...cells.map((cell) => cell.slot));
  const first = Math.min(0, ...cells.map((cell) => cell.slot));
  const out: string[] = [];
  for (let slot = first; slot <= last; slot += 1) out.push(at.get(slot)?.join('+') ?? '·');
  return out.join(' ');
};

export const describeView = (view: SortingView): DescribedView => {
  const cells = (row: 'top' | 'second') => [
    ...view.bars.filter((bar) => bar.row === row).map((bar) => ({ slot: bar.slot, text: describeBar(bar) })),
    ...view.loose.filter((number) => (number.row === 'second') === (row === 'second')).map((number) => ({ slot: number.slot, text: describeLoose(number) })),
  ];
  const below = cells('second');
  return {
    top: describeRow(cells('top'), view.bars.length),
    below: below.length ? describeRow(below, view.bars.length) : '',
    pointers: view.pointers.map(describePointer).join(' '),
  };
};

/** A box in the sorting drawing's own units. */
export interface DrawingBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
}

/**
 * Runs inside the page: whether a computed style's paint shows, so a shape filled with nothing, with
 * fill-opacity 0, or with a colour whose alpha is 0 (`transparent`, `rgba(…, 0)`, `rgb(… / 0)`) counts as hidden.
 */
export function paintShows(style: CSSStyleDeclaration): boolean {
  if (style.fill === 'none' || style.fill === 'transparent' || Number(style.fillOpacity) === 0) return false;
  const comma = /^rgba?\(([^)]*)\)$/.exec(style.fill)?.[1].split(',');
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/.exec(style.fill);
  const alpha = slash ? Number(slash[1]) / (slash[2] ? 100 : 1) : comma?.length === 4 ? Number(comma[3]) : 1;
  return alpha > 0;
}

/**
 * Runs inside the page: `shape`'s box in the drawing's own units, with any transform on it or its groups
 * applied, and the drawing's own place on screen (the stage camera's pan and zoom) taken back out.
 */
export function drawingBox(svg: SVGSVGElement | SVGElement, shape: SVGGraphicsElement): DrawingBox {
  const box = shape.getBBox();
  const fromScreen = (svg as SVGGraphicsElement).getScreenCTM()?.inverse();
  const onScreen = shape.getScreenCTM();
  const matrix = fromScreen && onScreen ? fromScreen.multiply(onScreen) : new DOMMatrix();
  const corners = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { left, right, top, bottom, cx: (left + right) / 2, cy: (top + bottom) / 2 };
}

/** The in-page helpers readView uses, passed in so its source can run inside the page on its own. */
export interface DrawingHelpers {
  paintShows: typeof paintShows;
  drawingBox: typeof drawingBox;
}

/** The source of a page function `(svg, roles) => SortingView`, with readView's helpers bound, for evaluate and stepToTheEnd. */
export const READ_VIEW_SOURCE = `(svg, roles) => (${readView.toString()})(svg, roles, { paintShows: ${paintShows.toString()}, drawingBox: ${drawingBox.toString()} })`;

/** Runs inside the page (through READ_VIEW_SOURCE): the visible bars, numbers and pointers of the sorting drawing `svg`. */
function readView(svg: SVGSVGElement | SVGElement, roles: Record<string, string>, { paintShows: shows, drawingBox: boxIn }: DrawingHelpers): SortingView {
  // How strongly a shape shows: its own fill-opacity times the opacity of it and every ancestor.
  const opacity = (element: Element) => {
    let value = Number(getComputedStyle(element).fillOpacity);
    for (let el: Element | null = element; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return 0;
      value *= Number(style.opacity);
    }
    return value;
  };
  // Drawn: not faded out, and painted with something that shows.
  const drawn = (element: Element) => opacity(element) > 0 && shows(getComputedStyle(element));
  const role = (colour: string) => roles[colour] ?? colour;
  const boxOf = (shape: SVGGraphicsElement) => boxIn(svg, shape);
  // A number's place: under place p at x = 95 + 60p; the top row's numbers at y = 230, the second row's lower.
  const placeOf = (centre: { cx: number; cy: number }) => ({
    slot: Math.round((centre.cx - 95) / 60),
    row: centre.cy < 225 ? ('above' as const) : centre.cy <= 235 ? ('top' as const) : ('second' as const),
  });
  // A number shows when it is drawn and has some size: one shrunk to nothing is as good as hidden.
  const sized = (element: SVGGraphicsElement) => {
    const box = boxOf(element);
    return box.right - box.left > 0 && box.bottom - box.top > 0;
  };
  const shown = (element: Element | null): element is SVGTextElement => !!element && element.tagName === 'text' && drawn(element) && sized(element as SVGTextElement);
  const visibleRects = Array.from(svg.querySelectorAll('rect')).filter(drawn);
  const owned = new Set<Element | null>(visibleRects.map((rect) => rect.nextElementSibling));
  const heightOf = (value: number) => Math.sqrt(Math.abs(value) * 90) * 2.2;
  // Marks for a shape's size and place across that differ from today's by more than 1 unit, or null.
  const shapeMarks = (size: [number, number][], across: number): string | null => {
    const marks = [
      ...(size.some(([got, want]) => Math.abs(got - want) > 1) ? [size.length === 1 ? `width ${Math.round(size[0][0])}` : `size ${size.map(([got]) => Math.round(got)).join('x')}`] : []),
      ...(Math.abs(across) > 1 ? [`across ${across > 0 ? '+' : ''}${Math.round(across)}`] : []),
    ];
    return marks.length ? marks.join(' ') : null;
  };
  // Today's opacities: a bar and its number at 1, or quick sort's greyed bar at 0.28 with its number at 0.78.
  const fadeMark = (bar: number, number: number | null): string | null => {
    const [wantBar, wantNumber] = bar < 0.9 ? [0.28, 0.78] : [1, 1];
    const off = Math.abs(bar - wantBar) > 0.02 || (number !== null && Math.abs(number - wantNumber) > 0.02);
    return off ? `opacity ${bar.toFixed(2)}/${number === null ? '-' : number.toFixed(2)}` : null;
  };
  const tallest = Math.max(0, ...visibleRects.map((rect) => heightOf(Number(rect.nextElementSibling?.textContent)) || 0));
  const secondBase = 220 + Math.ceil(tallest + 42);
  const bars = visibleRects
    .map((rect) => {
      const box = boxOf(rect);
      const label = rect.nextElementSibling?.tagName === 'text' ? rect.nextElementSibling : null;
      const value = label ? Number(label.textContent) : NaN;
      const height = box.bottom - box.top;
      const numberBox = shown(label) ? boxOf(label) : null;
      // Today's build centres the number across the bar, 10 below its base.
      const dx = numberBox ? numberBox.cx - box.cx : 0;
      const dy = numberBox ? numberBox.cy - (box.bottom + 10) : 0;
      // The top row rests on y = 220 and merge sort's second row on secondBase: the nearer one is the bar's row.
      const row = Math.abs(box.bottom - secondBase) < Math.abs(box.bottom - 220) ? ('second' as const) : ('top' as const);
      const offBase = box.bottom - (row === 'second' ? secondBase : 220);
      const slot = Math.round((box.left - 70) / 60);
      return {
        value,
        slot,
        row,
        colour: role(getComputedStyle(rect).fill),
        label: label ? role(getComputedStyle(label).fill) : '(no number)',
        number: numberBox ? { ...placeOf(numberBox), under: Math.abs(dx) <= 1 && Math.abs(dy) <= 1, dx: Math.round(dx), dy: Math.round(dy) } : null,
        offBase: Math.abs(offBase) <= 1 ? null : Math.round(offBase),
        shape: shapeMarks([[box.right - box.left, 50]], box.left - (70 + 60 * slot)),
        wrongHeight: Number.isNaN(value) || Math.abs(height - heightOf(value)) <= 0.5 ? null : Math.round(height),
        strength: opacity(rect) < 0.9 ? ('greyed' as const) : ('full' as const),
        fade: fadeMark(opacity(rect), numberBox && label ? opacity(label) : null),
      };
    })
    .sort((a, b) => a.slot - b.slot || a.row.localeCompare(b.row));
  const loose = Array.from(svg.querySelectorAll('text'))
    .filter((text) => !owned.has(text) && shown(text))
    .map((text) => ({ value: Number(text.textContent), colour: role(getComputedStyle(text).fill), ...placeOf(boxOf(text)) }))
    .sort((a, b) => a.slot - b.slot);
  const pointers = Array.from(svg.querySelectorAll('polygon'))
    .filter(drawn)
    .map((pointer) => {
      const box = boxOf(pointer);
      // Today's build draws each pointer's top at y = 245, under the numbers (which end at about 239).
      const moved = Math.round(box.top - 245);
      const slot = placeOf(box).slot;
      const geometry = shapeMarks([[box.right - box.left, 10], [box.bottom - box.top, 15]], box.cx - (95 + 60 * slot));
      const faded = Math.abs(opacity(pointer) - 1) > 0.02 ? `opacity ${opacity(pointer).toFixed(2)}` : null;
      const shape = [geometry, faded].filter((mark) => mark !== null).join(' ') || null;
      return { colour: role(getComputedStyle(pointer).fill), slot, moved: Math.abs(box.top - 245) <= 1 ? null : moved, shape };
    });
  return { bars, loose, pointers };
}
