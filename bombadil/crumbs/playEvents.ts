// What the last action did to the playback toolbar, for the playback spec
// (3a.5): a click counts by where it landed among the toolbar's parts of the
// state before (the open Speed list first, as it lies over the rest), and a
// drag by where it was pressed and released on the slider. A click on the
// rail at a fraction f of it pauses at 100f; a press on the thumb keeps the
// distance to the pointer, so a drag from it may land up to 3.2 off, and a
// click on it may change nothing; a drag released past the right end, by
// the thumb further past it than it is held, is exactly the end, past the left 0. For keys (3a.7b), the words a click on Run,
// Skip or a slot would bring. Pure but for the state it reads; it registers no extractor.
import type { Action } from '@antithesishq/bombadil/browser';
import { clickedBox } from './crumbsClicks.ts';
import type { RailSpot, ToolbarSpots } from './playPage.ts';
import { BUTTONS, type ButtonName, type PlaybackAction, type Range } from './playbackWatch.ts';
import type { RunEvent, RunWatch } from './runWatch.ts';

/** The toolbar of the state before: where its parts were, the slider's value, which buttons were on, and whether the Speed list was open. */
export type Before = { spots: ToolbarSpots; slider: number | null; on: Readonly<Record<ButtonName | 'slider', boolean>> | null };

/** How the slider was used: a click on the rail or the thumb, a drag from the rail or the thumb, released on it or past an end, or a key (3a.7b). */
export type SlideHow = 'click' | 'thumbClick' | 'drag' | 'thumbDrag' | 'pastEnd' | 'pastStart' | 'slide';

export type ToolbarClick =
  | { kind: 'button'; name: ButtonName; on: boolean }
  | { kind: 'slide'; how: SlideHow; to: Range; on: boolean }
  | { kind: 'menu' }
  | { kind: 'option'; label: string };

/** How far from the thumb's middle a press holds the thumb. */
const THUMB_PX = 11;
/** How much nearer the rail's middle than its value the thumb may be drawn. */
const THUMB_DRAWN_PX = 2;
/** How far above and below the rail a press still reaches the slider (its area is 40px high). */
const AROUND_RAIL_PX = 15;
/** How far a drag from the thumb may land from where the pointer was released. */
const THUMB_SLACK = 3.2;
/** How far a click or a drag from the rail may land from the pointer, for pixels and rounding. */
const RAIL_SLACK = 0.5;

const clamp = (value: number): number => Math.min(100, Math.max(0, value));
const around = (value: number, slack: number): Range => ({ min: clamp(value - slack), max: clamp(value + slack) });
/** A place in percent of the rail; past its ends, below 0 or above 100. */
const percentAt = (rail: RailSpot, x: number): number => ((x - rail.box.left) / (rail.box.right - rail.box.left)) * 100;
const valueAt = (rail: RailSpot, x: number): number => clamp(percentAt(rail, x));
const nearRail = (rail: RailSpot, point: { x: number; y: number }): boolean =>
  point.y >= rail.box.top - AROUND_RAIL_PX && point.y <= rail.box.bottom + AROUND_RAIL_PX;
const onRail = (rail: RailSpot, point: { x: number; y: number }): boolean =>
  nearRail(rail, point) && point.x >= rail.box.left && point.x <= rail.box.right;
const onThumb = (rail: RailSpot, point: { x: number; y: number }): boolean => nearRail(rail, point) && Math.abs(point.x - rail.thumbX) <= THUMB_PX;

/** A drag on the slider: where it lands, by where it was pressed and released. */
function dragOf(rail: RailSpot, from: { x: number; y: number }, to: { x: number; y: number }, current: number | null): { how: SlideHow; to: Range } | null {
  const thumb = onThumb(rail, from);
  if (!thumb && !onRail(rail, from)) return null;
  // Held off its middle, the thumb reaches an end up to that much later than the pointer.
  const late = thumb ? THUMB_PX + THUMB_DRAWN_PX : 0;
  if (to.x > rail.box.right + late) return { how: 'pastEnd', to: { min: 100, max: 100 } };
  if (to.x < rail.box.left - late) return { how: 'pastStart', to: { min: 0, max: 0 } };
  const lands = percentAt(rail, to.x);
  if (!thumb) return { how: 'drag', to: around(lands, RAIL_SLACK) };
  // The thumb keeps its distance to the pointer, as far as it was pressed off its middle.
  const off = current === null ? 0 : current - percentAt(rail, from.x);
  return { how: 'thumbDrag', to: around(lands + off, THUMB_SLACK) };
}

/** What the last action did to the toolbar, by its parts in the state before; null when it did not touch it. */
export function toolbarClickOf(action: Action | null, before: Before): ToolbarClick | null {
  if (action === null || typeof action !== 'object') return null;
  const { spots } = before;
  const rail = spots.rail;
  if ('MouseDrag' in action) {
    if (rail === null) return null;
    const drag = dragOf(rail, action.MouseDrag.from, action.MouseDrag.to, before.slider);
    return drag && { kind: 'slide', ...drag, on: before.on?.slider === true };
  }
  if (!('Click' in action)) return null;
  const option = clickedBox(action, spots.options.map((spot) => spot.box));
  if (option !== null) return { kind: 'option', label: spots.options[option].label };
  if (spots.menu !== null && clickedBox(action, [spots.menu.box]) !== null) return { kind: 'menu' };
  const button = BUTTONS.find((name) => {
    const box = spots.buttons[name]?.box;
    return box !== undefined && clickedBox(action, [box]) !== null;
  });
  if (button !== undefined) return { kind: 'button', name: button, on: before.on?.[button] === true };
  const point = action.Click.point;
  if (rail === null || !onRail(rail, point)) return null;
  const on = before.on?.slider === true;
  if (!onThumb(rail, point)) return { kind: 'slide', how: 'click', to: around(valueAt(rail, point.x), RAIL_SLACK), on };
  // A click on the thumb may move it a little, or not at all.
  const at = valueAt(rail, point.x);
  const current = before.slider ?? at;
  return { kind: 'slide', how: 'thumbClick', to: { min: clamp(Math.min(at, current) - THUMB_SLACK), max: clamp(Math.max(at, current) + THUMB_SLACK) }, on };
}

const ACTION_OF: Readonly<Record<ButtonName, PlaybackAction>> = {
  start: { type: 'start' }, back: { type: 'back' }, play: { type: 'toggle' }, next: { type: 'next' }, end: { type: 'end' },
};

/** The playback action of a click on an enabled button or slider; null for the Speed menu or a part that was off. */
export function playbackActionOf(click: ToolbarClick): PlaybackAction | null {
  switch (click.kind) {
    case 'button':
      return click.on ? ACTION_OF[click.name] : null;
    case 'slide':
      return click.on ? { type: 'slide', to: click.to } : null;
    case 'menu':
    case 'option':
      return null;
    default:
      return click satisfies never;
  }
}

/** The words a click would bring for a key's run events (3a.7b): Run (and runSame in a replay), Skip, or a swap that changed the numbers. */
export function keyRunWords(before: RunWatch, now: RunWatch, events: readonly RunEvent[]): string[] {
  const was = (type: RunEvent['type']) => events.some((event) => event.type === type);
  if (was('ran') && before.status === 'ready' && now.status === 'running') return ['run', ...(before.stages === 'after' ? ['runSame'] : [])];
  if (was('skipped') && before.status === 'running' && now.status !== 'running') return ['skip'];
  const swapped = before.status === 'ready' && now.status === 'ready' && before.board.values.join() !== now.board.values.join();
  return swapped && (was('clicked') || was('moved')) ? ['swap'] : [];
}
