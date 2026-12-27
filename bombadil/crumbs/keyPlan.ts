// What the keys spec's generator (keyActions.ts) does, as a pure reducer, and
// the pure policies it chooses by. The plan asks for a crumb (started over),
// then plays its game one segment at a time: before a try (0 to 3 turns on
// the slots, then Run), the try (Tabs a while and back to Skip, Skip at once,
// or the run left to end by itself) and, once over, Tabs past Share. Each
// segment is a list of acts done one after the other, some chosen only when
// they come up, by what the page shows then; a segment the page has moved
// past is dropped for the one it shows. A stop is reached by Tab, one a
// state (tabsTo). What the trace's words (`times`) say was never done weighs
// most. Unit tested in Node; it registers no extractor.
import { arrayCrumbOf, lockedSlots, nextFreeSlot } from './swapWatch.ts';
import { comesAfter, firstAfter, type FocusWatch, type Stop } from './focusWatch.ts';
import { KEYS } from './keyEvents.ts';

/** One way to use the slots before Run. */
export type SlotTurn = 'arrows' /* pick, 1 to 4 arrows, then unpick by Enter, Space or Escape, or leave it picked */ | 'tabSwap' /* pick, Tab on to another free slot, Enter or Space */ | 'unpick' /* pick, the same key again */ | 'clearOther' /* pick, Tab to another slot, Escape */ | 'deadEscape' /* pick, Tab off the slots, Escape: stays picked */ | 'edge' /* pick, arrows that way until past the last free slot */ | 'deadArrow' /* an arrow on a slot that is not picked */ | 'mouseArrows' /* pick by mouse, then arrows */;

/** The words each turn brings. */
export const TURN_WORDS: Readonly<Record<SlotTurn, readonly string[]>> = {
  arrows: ['move:left', 'move:right'],
  tabSwap: ['swap:enter', 'swap:space'],
  unpick: ['unpick:enter', 'unpick:space'],
  clearOther: ['clear:other'],
  deadEscape: ['deadEscape'],
  edge: ['edge:left', 'edge:right'],
  deadArrow: ['deadArrow'],
  mouseArrows: ['pick:mouse'],
};
const TURNS = Object.keys(TURN_WORDS) as SlotTurn[];

/** How often a word of the trace came up in this run. */
export type Times = (word: string) => number;
/** What each thing still owed adds to a weight of 1. */
const OWED = 8;
const owed = (times: Times, word: string): number => (times(word) === 0 ? OWED : 0);

/** Each SlotTurn with its weight: 1, and 8 more while a word it brings was never seen in this run. */
export function slotTurnOptions(times: Times): [number, SlotTurn][] {
  return TURNS.map((turn) => [TURN_WORDS[turn].some((word) => times(word) === 0) ? 1 + OWED : 1, turn]);
}

/** The Tabs from the focus to `to` (through the wrap when it lies behind); null when `to` is no stop now. A wrap costs up to one Tab more. */
export function tabsTo(focus: FocusWatch, to: Stop, stops: readonly Stop[]): number | null {
  const at = stops.indexOf(to);
  if (at < 0 || focus.status === 'away') return null;
  if (focus.status === 'on' && focus.stop === to) return 0;
  if (focus.status === 'wrapped') return at + 1;
  const place = focus.status === 'on' ? focus.stop : focus.from;
  const first = firstAfter(stops, place);
  const from = first === null ? stops.length : stops.indexOf(first);
  return from <= at ? at - from + 1 : stops.length - from + 1 + at + 1;
}

export type Key = 'enter' | 'space' | 'escape' | 'left' | 'right';
export const CODES: Readonly<Record<Key, number>> = KEYS;
const wayOf = (key: 'left' | 'right'): 1 | -1 => (key === 'right' ? 1 : -1);

export type Act =
  | { type: 'tabTo'; stop: Stop }
  | { type: 'tabs'; count: number }
  | { type: 'key'; key: Key }
  | { type: 'clickSlot'; slot: number }
  | { type: 'clickRun' }
  /** 5× chosen by mouse in the Speed menu. */
  | { type: 'fast' }
  /** Skip stays focused while the run ends by itself. */
  | { type: 'awaitEnd' }
  /** Chosen when they come up: a turn on the slots, Run, back to Skip and press it, the help, the next crumb. */
  | { type: 'turn' }
  | { type: 'run' }
  | { type: 'skip' }
  | { type: 'help' }
  | { type: 'next' };

/** A part of a game: before try `k`, try `k`, or over. */
export type Segment = { kind: 'before' | 'try' | 'over'; k: number };

export type Plan =
  /** The next crumb: start over, then ask; play the next crumb shown after `from`. */
  | { status: 'asking'; reply: string; from: string | null; startedOver: boolean }
  /** The game of `arrival`: the acts still to do in `segment`, and how the coming or current try ends. */
  | { status: 'game'; arrival: string; segment: Segment | null; acts: Act[]; end: TryEnd | null };

export type PlanEvent =
  | { type: 'chose'; reply: string }
  | { type: 'startedOver' }
  | { type: 'shown'; arrival: string }
  | { type: 'planned'; segment: Segment; acts: Act[]; end: TryEnd | null }
  /** The first act was done. */
  | { type: 'done' }
  /** The first act is done by these acts instead. */
  | { type: 'replaced'; acts: Act[] };

export function planTransition(plan: Plan, event: PlanEvent): Plan {
  switch (event.type) {
    case 'chose':
      return { status: 'asking', reply: event.reply, from: plan.status === 'asking' ? plan.from : plan.arrival, startedOver: false };
    case 'startedOver':
      return plan.status === 'asking' && !plan.startedOver ? { ...plan, startedOver: true } : plan;
    case 'shown':
      return plan.status === 'asking' && plan.startedOver && plan.from !== event.arrival
        ? { status: 'game', arrival: event.arrival, segment: null, acts: [], end: null } : plan;
    case 'planned':
      return plan.status === 'game' ? { ...plan, segment: event.segment, acts: event.acts, end: event.end } : plan;
    case 'done':
      return plan.status === 'game' && plan.acts.length > 0 ? { ...plan, acts: plan.acts.slice(1) } : plan;
    case 'replaced':
      return plan.status === 'game' && plan.acts.length > 0 ? { ...plan, acts: [...event.acts, ...plan.acts.slice(1)] } : plan;
    default:
      return event satisfies never;
  }
}

/** The segment a game shows. */
export function segmentOf(status: 'ready' | 'running' | 'over', tries: number): Segment {
  return { kind: status === 'ready' ? 'before' : status === 'running' ? 'try' : 'over', k: tries };
}
export const sameSegment = (a: Segment | null, b: Segment): boolean => a !== null && a.kind === b.kind && a.k === b.k;

/** Whether a reply's crumb is drawn on two stages. */
export const twoStages = (reply: string): boolean => {
  const { template } = arrayCrumbOf(reply);
  return template === 'insertion-beats-merge' || template === 'upset-bst-beats-avl';
};

type Pick = <T>(list: readonly T[]) => T | null;
type Weigh = <T>(options: readonly [number, T][]) => T | null;
/** The one of these keys owed most, by the words they bring (`<prefix>:<key>`). */
const keyOf = <K extends Key>(keys: readonly K[], prefix: string, times: Times, weigh: Weigh): K =>
  weigh(keys.map((key): [number, K] => [1 + owed(times, `${prefix}:${key}`), key])) ?? keys[0];

/** What a turn is planned from: the board, the focus and stops now, the words so far and the random choices. */
export type TurnAt = { reply: string; values: readonly number[]; picked: number | null; focus: FocusWatch; stops: readonly Stop[]; times: Times; pick: Pick; weigh: Weigh };

/** Arrows from `slot`, 1 to `most`, each way owed most where it can go, an arrow over a locked slot first while owed. */
function arrows(at: TurnAt, slot: number, most: number): Act[] {
  const acts: Act[] = [];
  let place = slot;
  const count = at.weigh([[3, 1], [3, 2], [2, 3], [1, 4]].filter(([, n]) => n <= most) as [number, number][]) ?? 1;
  for (let i = 0; i < count; i++) {
    const ways = (['left', 'right'] as const).flatMap((key) => {
      const to = nextFreeSlot(at.reply, at.values.length, place, wayOf(key));
      if (to === null) return [];
      return [[1 + owed(at.times, `move:${key}`) + (Math.abs(to - place) > 1 ? owed(at.times, 'moveOver') : 0), { key, to }] as [number, { key: 'left' | 'right'; to: number }]];
    });
    const way = at.weigh(ways);
    if (way === null) break;
    acts.push({ type: 'key', key: way.key });
    place = way.to;
  }
  return acts;
}

/** How a pick is left: Enter or Space unpicks, Escape clears, or it stays picked (for Run with a slot picked). */
const ending = (at: TurnAt): Act[] => {
  const end = at.weigh<Key | null>([
    [1 + owed(at.times, 'unpick:enter'), 'enter'], [1 + owed(at.times, 'unpick:space'), 'space'],
    [1 + owed(at.times, 'clear:same'), 'escape'], [1 + owed(at.times, 'runPicked'), null],
  ]);
  return end === null ? [] : [{ type: 'key', key: end }];
};

/** The acts of a turn on the slots. A slot ahead of the focus is chosen where it can be, so no Tab goes round the page. */
export function turnActs(turn: SlotTurn, at: TurnAt): Act[] {
  const locked = lockedSlots(at.reply);
  const free = at.values.map((_, i) => i).filter((i) => !locked.includes(i));
  const place = at.focus.status === 'on' ? at.focus.stop : at.focus.status === 'nowhere' ? at.focus.from : null;
  const ahead = (slots: number[]) => {
    const found = slots.filter((i) => place === null || comesAfter(`slot:${i}`, place) || place === `slot:${i}`);
    return found.length > 0 ? found : slots;
  };
  const later = (a: number) => free.filter((i) => i > a);
  const edgeKey = keyOf(['left', 'right'] as const, 'edge', at.times, at.weigh);
  const beyond = (a: number) => free.filter((i) => (edgeKey === 'right' ? i > a : i < a)).length;
  const among = (): number[] => {
    switch (turn) {
      case 'tabSwap':
      case 'clearOther':
        return free.filter((i) => later(i).length > 0);
      case 'deadArrow':
        return free.filter((i) => i !== at.picked);
      case 'edge':
        return free.filter((i) => beyond(i) <= 3);
      default:
        return free;
    }
  };
  const a = at.pick(ahead(among()));
  if (a === null) return [];
  const pickKey = keyOf(['enter', 'space'] as const, 'pick', at.times, at.weigh);
  // Escape on the slot first clears a pick left over, so the next key picks.
  const reach: Act[] = [{ type: 'tabTo', stop: `slot:${a}` }, ...(at.picked !== null ? [{ type: 'key', key: 'escape' } as const] : [])];
  const picked: Act[] = [...reach, { type: 'key', key: pickKey }];
  const b = at.pick(later(a)) ?? a;
  switch (turn) {
    case 'arrows':
      return [...picked, ...arrows(at, a, 4), ...ending(at)];
    case 'tabSwap':
      return [...picked, { type: 'tabTo', stop: `slot:${b}` }, { type: 'key', key: keyOf(['enter', 'space'] as const, 'swap', at.times, at.weigh) }];
    case 'unpick': {
      const key = keyOf(['enter', 'space'] as const, 'unpick', at.times, at.weigh);
      return [...reach, { type: 'key', key }, { type: 'key', key }];
    }
    case 'clearOther':
      return [...picked, { type: 'tabTo', stop: `slot:${b}` }, { type: 'key', key: 'escape' }];
    case 'deadEscape': {
      const off = firstAfter(at.stops, `slot:${free.at(-1) ?? a}`);
      return off === null ? picked : [...picked, { type: 'tabTo', stop: off }, { type: 'key', key: 'escape' }];
    }
    case 'edge':
      return [...picked, ...Array.from({ length: beyond(a) + 1 }, (): Act => ({ type: 'key', key: edgeKey })), ...ending(at)];
    case 'deadArrow':
      return [{ type: 'tabTo', stop: `slot:${a}` }, { type: 'key', key: keyOf(['left', 'right'] as const, 'move', at.times, at.weigh) }];
    case 'mouseArrows':
      return [...(at.picked !== null ? reach : []), { type: 'clickSlot', slot: a }, ...arrows(at, a, 3), ...ending(at)];
    default:
      return turn satisfies never;
  }
}

/** The acts of Run: by Enter or Space where it is, or now and then by mouse. */
export function runActs(times: Times, weigh: Weigh): Act[] {
  const by = weigh<Key | 'mouse'>([[3 + owed(times, 'run:enter'), 'enter'], [3 + owed(times, 'run:space'), 'space'], [1 + owed(times, 'run:mouse'), 'mouse']]);
  return by === 'mouse' ? [{ type: 'clickRun' }] : [{ type: 'tabTo', stop: 'run' }, { type: 'key', key: by ?? 'enter' }];
}

/** The acts of Skip: back to it, then Enter or Space. */
export const skipActs = (times: Times, weigh: Weigh): Act[] =>
  [{ type: 'tabTo', stop: 'skip' }, { type: 'key', key: keyOf(['enter', 'space'] as const, 'skip', times, weigh) }];

/** The acts of the help: Tab to it, Enter or Space. */
export const helpActs = (pick: Pick): Act[] => [{ type: 'tabTo', stop: 'help' }, { type: 'key', key: pick(['enter', 'space'] as const) ?? 'enter' }];

/** How a try ends: Tabs a while (`tabs`), then back to Skip; Skip at once (0 Tabs); or by itself. */
export type TryEnd = { kind: 'skip'; tabs: number; help: boolean } | { kind: 'natural' };

/**
 * The acts of a segment: before a try its turns (and 5× for a run left to end
 * by itself) and Run; a try Tabs a while (the help on the way, Skip's next
 * stop) and back to Skip, or waits for its end; once over, Tabs to Share and
 * past it, never pressing it, and asks for the next crumb.
 */
export function segmentActs(segment: Segment, at: { turns: number; end: TryEnd; pastShare: number }): Act[] {
  switch (segment.kind) {
    case 'before':
      return [...Array.from({ length: at.turns }, (): Act => ({ type: 'turn' })), ...(at.end.kind === 'natural' ? [{ type: 'fast' } as const] : []), { type: 'run' }];
    case 'try':
      if (at.end.kind === 'natural') return [{ type: 'awaitEnd' }];
      return [...(at.end.help ? [{ type: 'help' } as const] : []), ...(at.end.tabs > 0 ? [{ type: 'tabs', count: at.end.tabs } as const] : []), { type: 'skip' }];
    case 'over':
      return [{ type: 'tabTo', stop: 'share' }, { type: 'tabs', count: at.pastShare }, { type: 'next' }];
    default:
      return segment.kind satisfies never;
  }
}
