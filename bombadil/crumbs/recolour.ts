// A theme switch at rest changes colours and nothing else (3a.6), as a pure
// reducer for headerExtractor.ts. While the stages rest in one place, their
// shapes are kept; once a theme click came, the shapes before it are kept and
// those after it are watched until they stand still for 300ms. Then the two
// looks are compared (lookDifference): the same shapes in the same order and
// places, the same opacities and line widths, and each fill and stroke turned into its pair
// of the other theme (themeWatch.ts, SHAPE_COLOURS). Anything else that
// happens (playing, a step, a swap, leaving) gives the switch up with no
// compare. Unit tested in Node.
import { SHAPE_COLOURS, channelsOf, near, type Theme } from './themeWatch.ts';

/** One drawn shape; box in window px ([x, y, width, height]); line: its stroke width in the drawing's px; opacity through its parents. */
export type Shape = { stage: number; tag: string; text: string; fill: string; stroke: string; line: number; opacity: number; box: [number, number, number, number] };
/**
 * What a switch may change besides colours until two bugs are fixed: in the
 * drawing before a run, numbers may move down a little (B55); at the end of
 * a run, a whole stage may be zoomed by a hair (B56); elsewhere nothing.
 */
export type Allowance = 'late font' | 'refit' | null;

/** How far a shape may move (px), its opacity change, its colour channels stray, and its line thicken (px). */
const BOX_SLACK = 1;
/**
 * How far a text may move down (px). Temporary (B55): the numbers drawn
 * before the web font came stand up to 1.8px too high until a redraw, such as
 * a theme switch. Drop the `late font` allowance when fixing B55.
 */
const FONT_DROP = 2.5;
const LINE_SLACK = 0.1;
const OPACITY_SLACK = 0.02;
const COLOUR_SLACK = 3;
/** How long the shapes must stand still before they count as resting, or a switch's are compared. */
export const REST_MS = 300;

/** Colours that are the same in both themes. */
const isFixed = (colour: string): boolean => {
  if (colour.trim() === 'none') return true;
  const c = channelsOf(colour);
  return c !== null && ((c[3] === 0 && c[0] === 0 && c[1] === 0 && c[2] === 0) || (c[0] === 0 && c[1] === 0 && c[2] === 0 && c[3] === 1));
};
const exactly = (a: string, b: string): boolean => near(a, b, 0);

/** Null when `after` may be `before` redrawn from theme `from` to `to`, else the difference in words. */
function colourDifference(what: string, before: string, after: string, from: Theme, to: Theme): string | null {
  const wrong = `its ${what} went from ${before} to ${after}`;
  if (isFixed(before) || isFixed(after)) return before.trim() === after.trim() || exactly(before, after) ? null : `${wrong}, but it must stay`;
  if (from === to) return near(before, after, COLOUR_SLACK) ? null : `${wrong} in the same theme`;
  const was = SHAPE_COLOURS[from].findIndex((colour) => exactly(colour, before));
  if (was >= 0) {
    const wanted = SHAPE_COLOURS[to][was];
    return near(after, wanted, COLOUR_SLACK) ? null : `${wrong}, not ${wanted}`;
  }
  const is = SHAPE_COLOURS[to].findIndex((colour) => exactly(colour, after));
  if (is >= 0) {
    const pair = SHAPE_COLOURS[from][is];
    return near(before, pair, COLOUR_SLACK) ? null : `${wrong}, but ${after} comes only from ${pair}`;
  }
  // Both off the table: a colour on its way between two (in the middle of a step) moves as well.
  return exactly(before, after) ? `${wrong}: it was not redrawn` : null;
}

/** Whether a shape moved or grew by more than its slack. */
const hasMoved = (a: Shape, b: Shape, allowed: Allowance): boolean =>
  a.box.some((n, k) => {
    const drops = allowed === 'late font' && a.tag === 'text' && k === 1 && b.box[k] > n;
    return Math.abs(n - b.box[k]) > (drops ? FONT_DROP : BOX_SLACK);
  });
const boxWords = (box: Shape['box']): string => `[${box.map((n) => Math.round(n * 10) / 10).join(', ')}]`;

/** How much a redraw may zoom a whole stage to fit it anew. Temporary (B56): drop `refitted` when fixing it. */
const REFIT_ZOOM = 0.01;
/** How well every shape must follow the new fit (px). */
const REFIT_SLACK = 0.3;
/** Whether a shape takes up room: the arrow heads in the drawing's defs have an empty box at the window's corner, which no zoom moves. */
const hasRoom = ({ box }: Shape): boolean => box[2] > 0 || box[3] > 0;
/** The outer box of the shapes that take up room. */
function outerOf(all: readonly Shape[]): { left: number; top: number; width: number; height: number } {
  const shapes = all.filter(hasRoom);
  const left = Math.min(...shapes.map(({ box }) => box[0]));
  const top = Math.min(...shapes.map(({ box }) => box[1]));
  const right = Math.max(...shapes.map(({ box }) => box[0] + box[2]));
  return { left, top, width: right - left, height: Math.max(...shapes.map(({ box }) => box[1] + box[3])) - top };
}
/** The shapes of `before` as the stage draws them once it was zoomed a little to fit as in `after`, or `before` itself when it was not. */
function refitted(before: readonly Shape[], after: readonly Shape[]): readonly Shape[] {
  if (before.length === 0 || before.length !== after.length) return before;
  const a = outerOf(before);
  const b = outerOf(after);
  const zoom = a.width > 0 ? b.width / a.width : 1;
  // A zoom moves the corner by no more than the drawing's own size explains.
  const reach = Math.abs(zoom - 1) * (a.width + a.height) + REFIT_SLACK;
  if (Math.abs(zoom - 1) > REFIT_ZOOM || Math.abs(b.left - a.left) > reach || Math.abs(b.top - a.top) > reach) return before;
  const moved = before.map((shape): Shape => {
    if (!hasRoom(shape)) return shape;
    const [x, y, width, height] = shape.box;
    return { ...shape, box: [b.left + (x - a.left) * zoom, b.top + (y - a.top) * zoom, width * zoom, height * zoom] };
  });
  const follows = moved.every((shape, i) => shape.box.every((n, k) => Math.abs(n - after[i].box[k]) <= REFIT_SLACK));
  return follows ? moved : before;
}

/** Null when `after` (in theme `to`) is `before` (in `from`) redrawn, else the first difference in words. */
export function lookDifference(before: readonly Shape[], after: readonly Shape[], from: Theme, to: Theme, allowed: Allowance = null): string | null {
  if (before.length !== after.length) return `the stages drew ${before.length} shapes in ${from} and ${after.length} in ${to}`;
  const stages = [...new Set(before.map((shape) => shape.stage))];
  const fitted = allowed !== 'refit' ? before : stages.flatMap((stage) => refitted(before.filter((shape) => shape.stage === stage), after.filter((shape) => shape.stage === stage)));
  for (let i = 0; i < before.length; i += 1) {
    const a = fitted[i];
    const b = after[i];
    const name = `shape ${i + 1} (${a.tag} ${JSON.stringify(a.text)} on stage ${a.stage + 1})`;
    if (a.stage !== b.stage || a.tag !== b.tag || a.text !== b.text) {
      return `${name} became ${b.tag} ${JSON.stringify(b.text)} on stage ${b.stage + 1} from ${from} to ${to}`;
    }
    if (hasMoved(a, b, allowed)) return `${name} moved from ${boxWords(a.box)} to ${boxWords(b.box)} from ${from} to ${to}`;
    if (Math.abs(a.opacity - b.opacity) > OPACITY_SLACK) return `${name}'s opacity went from ${a.opacity} to ${b.opacity} from ${from} to ${to}`;
    if (a.opacity === 0 || b.opacity === 0) continue;
    const colour = colourDifference('fill', a.fill, b.fill, from, to) ?? colourDifference('stroke', a.stroke, b.stroke, from, to);
    if (colour !== null) return `${name}: ${colour} from ${from} to ${to}`;
    if (Math.abs(a.line - b.line) > LINE_SLACK) return `${name}'s line went from ${a.line}px to ${b.line}px from ${from} to ${to}`;
  }
  return null;
}

export type Recolour =
  /** Nothing to compare: playing, landing, acting or away. */
  | { status: 'moving' }
  /** The stages show `shapes` at `place` in `theme`, unchanged since `since`. */
  | { status: 'resting'; place: string; theme: Theme; shapes: Shape[]; since: number }
  /** A theme click came while resting: `before` was the look; `shapes` the look since `since`, null before the first. */
  | { status: 'switched'; place: string; from: Theme; before: Shape[]; to: Theme; shapes: Shape[] | null; since: number };
/**
 * place: what tells where the stages rest (null: playing, landing or away).
 * acted: anything but Wait and theme or About clicks happened. settled:
 * false while the page does not show its theme yet (a stalled page may show
 * an old picture for a while), so a switch is not compared until it does;
 * themeWatch.ts looks after a page that never does. allowed: see Allowance.
 */
export type RecolourInput = { place: string | null; theme: Theme | null; clicked: boolean; acted: boolean; shapes: Shape[]; now: number; settled?: boolean; allowed?: Allowance };
export type RecolourStep = { state: Recolour; difference: string | null; words: string[] };

export const MOVING: Recolour = { status: 'moving' };

/** The trace's word for a switch compared: from one theme to the other, or back to the same. */
export const recolourWord = (from: Theme, to: Theme): string => (from === to ? 'recoloured:back' : `recoloured:${from}>${to}`);

/** Whether two looks in one theme are the same shapes. */
const sameShapes = (a: readonly Shape[], b: readonly Shape[], theme: Theme): boolean => lookDifference(a, b, theme, theme) === null;
const quiet = (state: Recolour): RecolourStep => ({ state, difference: null, words: [] });
const restFrom = (input: RecolourInput, place: string, theme: Theme): Recolour => ({ status: 'resting', place, theme, shapes: input.shapes, since: input.now });

export function recolourTransition(state: Recolour, input: RecolourInput): RecolourStep {
  const { place, theme } = input;
  if (input.acted || place === null || theme === null) return quiet(MOVING);
  switch (state.status) {
    case 'moving':
      return quiet(input.clicked ? MOVING : restFrom(input, place, theme));
    case 'resting': {
      if (state.place !== place) return quiet(input.clicked ? MOVING : restFrom(input, place, theme));
      if (input.clicked) {
        const rested = input.now - state.since >= REST_MS;
        if (!rested) return quiet(MOVING);
        return quiet({ status: 'switched', place, from: state.theme, before: state.shapes, to: theme, shapes: input.shapes, since: input.now });
      }
      if (state.theme !== theme || !sameShapes(state.shapes, input.shapes, theme)) return quiet(restFrom(input, place, theme));
      return quiet(state);
    }
    case 'switched': {
      if (state.place !== place) return quiet(MOVING);
      if (input.clicked) return quiet({ ...state, to: theme, shapes: input.shapes, since: input.now });
      if (state.to !== theme || state.shapes === null || input.settled === false || !sameShapes(state.shapes, input.shapes, theme)) {
        return quiet({ ...state, to: theme, shapes: input.shapes, since: input.now });
      }
      if (input.now - state.since < REST_MS) return quiet(state);
      const difference = lookDifference(state.before, input.shapes, state.from, state.to, input.allowed ?? null);
      return { state: { status: 'resting', place, theme, shapes: input.shapes, since: input.now }, difference, words: [recolourWord(state.from, state.to)] };
    }
    default:
      return state satisfies never;
  }
}
