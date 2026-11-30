import { expect } from '@playwright/test';
import { describeSlots, keysOf, type DrawnSlot, type HashTableState, type SortingRow } from './hash-table-page';

/**
 * Checks the hash table e2e tests share, built on what HashTablePage reads. They touch no
 * selectors: HashTablePage does that.
 */

const show = (value: unknown) => JSON.stringify(value);

export const FINISHED = 'Finished. Replay it, step back through it, or run another.';
/** The table written as describeSlots writes it: `table({ 1: 12, 2: 'DEL' })` is "0:_ 1:12 2:DEL 3:_ ... 10:_". */
export const table = (filled: Record<number, number | 'DEL'>): string =>
  Array.from({ length: 11 }, (_, i) => `${i}:${filled[i] ?? '_'}`).join(' ');

/** The buckets the pointer sat under across `steps`, in the order the probe visited them. */
export const probeOrder = (steps: HashTableState[]): number[] =>
  steps
    .map((step) => step.pointer.under)
    .filter((index): index is number => index !== null)
    .filter((index, i, all) => i === 0 || all[i - 1] !== index);

/** What a user compares between two moments in one theme: the table, lit buckets and their colours, pointer, C line and code panel text. */
export const summary = (state: HashTableState) => ({
  table: describeSlots(state.slots),
  lit: state.lit,
  litColours: state.litColours,
  pointerUnder: state.pointer.under,
  codeLine: state.codeLine,
  narration: state.narration,
});

/** summary() without colours, for comparing moments across a theme switch. */
export const shape = (state: HashTableState) => {
  const { litColours: _colours, ...rest } = summary(state);
  return rest;
};

/** Checks the code panel shows only the operation's title during a run: no h(k), probe count or outcome text. */
export const expectNoStepStatus = (state: HashTableState, title: string, context: string) => {
  expect(state.narration.title, `${context}: the code panel title should name the operation`).toBe(title);
  expect(
    [ '', FINISHED ],
    `${context}: the code panel body should be empty during a run (no step status line such as "h(k) = k % 11", "Probes:" or "Placed at slot"), or "${FINISHED}" once it ends; it was "${state.narration.body}"`,
  ).toContain(state.narration.body);
};

/** Checks the probe pointer sits under `index` (null: hidden) and that there is one pointer at most. */
export const expectPointer = (state: HashTableState, index: number | null, context: string) => {
  expect(state.pointer.count, `${context}: number of [data-hash-pointer] drawn (sorting's one pointer)`).toBeLessThanOrEqual(1);
  expect(
    state.pointer.under,
    `${context}: the bucket the probe pointer sits under (${index === null ? 'none: hidden when no bucket is probed' : `bucket ${index}`}); pointer ${show(state.pointer)}`,
  ).toBe(index);
};

/**
 * Where the drawn buckets disagree with sorting's row, or [] when they agree: bucket i's rect has
 * sorting bar i's x and bottom and is 50 × 50, its number is centred where sorting writes value i,
 * and its key is centred in the bucket.
 */
export const rowMismatches = (state: HashTableState, row: SortingRow): string[] =>
  state.slots.flatMap((slot) => {
    const bar = row.bars[slot.index];
    const value = row.values[slot.index];
    const box = slot.box;
    if (!box) return [`bucket ${slot.index}: no [data-hash-box] rect drawn`];
    const issues: string[] = [];
    const want = { x: bar.x, bottom: round(bar.y + bar.height), width: 50, height: 50 };
    const got = { x: box.x, bottom: round(box.y + box.height), width: box.width, height: box.height };
    if (show(got) !== show(want)) issues.push(`bucket ${slot.index} rect ${show(got)}, want sorting bar ${slot.index}'s ${show(want)}`);
    const label = slot.labelCentre;
    if (!label || Math.abs(label.x - value.x) > 1 || Math.abs(label.y - value.y) > 1.5)
      issues.push(`bucket ${slot.index} number "${slot.label}" centred at ${show(label)}, want where sorting writes value ${slot.index}: ${show(value)}`);
    const key = slot.valueCentre;
    if (key && (Math.abs(key.x - (box.x + box.width / 2)) > 1 || key.y <= box.y || key.y >= box.y + box.height))
      issues.push(`bucket ${slot.index} key "${slot.value}" centred at ${show(key)}, want centred in its rect ${show(box)}`);
    return issues;
  });

const round = (n: number) => Math.round(n * 100) / 100;

/** The pointer's size and how far its tip sits below bucket `index`'s bottom edge. */
export const pointerPlacement = (state: HashTableState, index: number) => {
  const pointer = state.pointer.box;
  const bucket = state.slots[index]?.box;
  return pointer && bucket
    ? { width: pointer.width, height: pointer.height, belowBucket: Math.round(pointer.y - (bucket.y + bucket.height)) }
    : { missing: `pointer ${show(pointer)}, bucket ${index} ${show(bucket)}` };
};

/** Checks a drawn table is one linear probing could build: every key sits at or after its home bucket with no gap. */
export const expectReachable = (slots: DrawnSlot[], context: string) => {
  for (const slot of slots.filter((s) => s.kind === 'occupied')) {
    const key = Number(slot.value);
    for (let i = key % 11; i !== slot.index; i = (i + 1) % 11) {
      expect(slots[i].kind, `${context}: key ${key} in bucket ${slot.index} was probed past bucket ${i}, which should be full (${describeSlots(slots)})`).not.toBe('empty');
    }
  }
};

/** Checks a generated table: 5 or 6 distinct keys from 0 to 99, at least two sharing a home bucket, no tombstones. */
export const expectGeneratedTable = (slots: DrawnSlot[], context: string) => {
  const keys = keysOf(slots);
  const drawn = describeSlots(slots);
  expect(keys.length, `${context}: number of keys stored (${drawn})`).toBeGreaterThanOrEqual(5);
  expect(keys.length, `${context}: number of keys stored (${drawn})`).toBeLessThanOrEqual(6);
  expect(new Set(keys).size, `${context}: keys should be distinct (${drawn})`).toBe(keys.length);
  expect(keys.every((key) => key >= 0 && key <= 99), `${context}: every key should be from 0 to 99 (${drawn})`).toBe(true);
  const homes = keys.map((key) => key % 11);
  expect(new Set(homes).size, `${context}: at least two keys should share a home bucket k % 11 (homes ${show(homes)}, table ${drawn})`).toBeLessThan(keys.length);
  expect(slots.filter((s) => s.kind === 'tombstone').map((s) => s.index), `${context}: DEL buckets in a new table (${drawn})`).toEqual([]);
  expectReachable(slots, context);
};
