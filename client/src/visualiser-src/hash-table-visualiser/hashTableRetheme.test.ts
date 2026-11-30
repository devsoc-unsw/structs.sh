// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HashOp, HashRunResult, HashSlot } from '@/Services/challenges/challenges';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import GraphicalDataStructureFactory from '@/visualiser-src/common/GraphicalDataStructureFactory';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { VisualiserSession } from '@/visualiser/session';
import {
  allShownValues,
  canvasMarkup,
  expectedValues,
  isDashed,
  K,
  pictureOf,
  resetCanvases,
  setUpHashTableEnvironment,
  show,
  T,
  table,
  wasmRun,
} from '@/test/hashTableVisualiser';
import { litRoles } from '@/test/hashTableLook';
import GraphicalHashTable from './data-structure/GraphicalHashTable';

/**
 * VisualiserSession with a hash table: retheme() redraws it, tombstones included, idle or mid-run
 * (docs/hash-table.md, step R). Needs `pnpm run challenges` first.
 */

setUpHashTableEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => {
  vi.restoreAllMocks();
  setCanvasTheme();
});

const ins = (key: number): HashOp => ({ kind: 'insert', key });

describe('VisualiserSession.retheme() on a hash table with tombstones', () => {
  const TOMBSTONED = table({ 0: K(22), 3: T, 4: K(14), 5: T });
  type Seen = { slots: HashSlot[]; ink: string };
  let instances: { table: GraphicalHashTable; inserts: Seen[] }[] = [];
  const latest = () => instances[instances.length - 1];

  const attach = () => {
    instances = [];
    vi.spyOn(GraphicalDataStructureFactory, 'create').mockImplementation(() => {
      const hashTable = new GraphicalHashTable();
      const entry = { table: hashTable, inserts: [] as Seen[] };
      const insert = hashTable.insert.bind(hashTable);
      hashTable.insert = (value: number) => {
        entry.inserts.push({ slots: hashTable.slots, ink: canvasTheme.ink });
        return insert(value);
      };
      instances.push(entry);
      return hashTable;
    });
    const session = new VisualiserSession();
    session.attach('Hash Tables', canvasThemes.light, [], undefined, true);
    latest().table.loadSlots(TOMBSTONED);
    return session;
  };

  const expectDark = (label: string) => {
    const markup = canvasMarkup();
    const { dark, light } = canvasThemes;
    expect(
      markup.includes(String(dark.ink).toLowerCase()),
      `${label}: canvas should use dark ink ${dark.ink}`
    ).toBe(true);
    expect(
      markup.includes(String(dark.nodeFill).toLowerCase()),
      `${label}: canvas should use dark nodeFill ${dark.nodeFill}`
    ).toBe(true);
    expect(
      markup.includes(String(light.ink).toLowerCase()),
      `${label}: light ink ${light.ink} must be gone`
    ).toBe(false);
  };

  it('idle: redraws the same tombstones in the dark theme', () => {
    const session = attach();
    session.retheme(canvasThemes.dark);
    expect(latest().table.slots, `idle retheme(dark) of ${pictureOf(TOMBSTONED)}`).toEqual(
      TOMBSTONED
    );
    expect(allShownValues(), 'idle retheme(dark): buckets drawn').toEqual(
      TOMBSTONED.map(expectedValues)
    );
    [3, 5].forEach((i) =>
      expect(
        isDashed(i),
        `idle retheme(dark) of ${pictureOf(TOMBSTONED)}: DEL bucket ${i} dashed`
      ).toBe(true)
    );
    expect(litRoles(), 'idle retheme(dark): no bucket lit').toEqual({});
    expectDark('idle retheme(dark)');
    session.dispose();
  });

  it('mid-run insert 25 over a tombstone: rebuilds from the pre-run slots, stays paused at the same step, redraws dark', () => {
    const session = attach();
    const after: HashRunResult = wasmRun(TOMBSTONED, ins(25));
    expect(session.run('insert', ['25']), `run insert 25 on ${pictureOf(TOMBSTONED)}`).toBe('');
    const original = latest();
    expect(
      original.table.slots,
      `insert 25 on ${pictureOf(TOMBSTONED)} should give ${pictureOf(after.slots)}`
    ).toEqual(after.slots);
    session.pause();
    const { stepTimes } = session.getSnapshot();
    expect(
      stepTimes.length >= 3,
      `insert 25 should have several steps; stepTimes ${show(stepTimes)}`
    ).toBe(true);
    session.seekToTime(stepTimes[1]);
    const before = session.getSnapshot();

    session.retheme(canvasThemes.dark);
    const rebuilt = latest();
    const now = session.getSnapshot();
    expect(
      rebuilt !== original,
      'mid-run retheme(dark) should build a new GraphicalHashTable'
    ).toBe(true);
    expect(
      rebuilt.inserts,
      `mid-run retheme(dark): the rebuilt table should replay insert(25) once, in dark ink, starting from the pre-run slots ${pictureOf(TOMBSTONED)}; saw ${show(rebuilt.inserts)}`
    ).toEqual([{ slots: TOMBSTONED, ink: canvasThemes.dark.ink }]);
    expect(rebuilt.table.slots, 'rebuilt table after replaying insert 25').toEqual(after.slots);
    expect(now.lastRun, 'retheme keeps lastRun').toEqual(before.lastRun);
    expect(now.step, `retheme keeps step ${before.step}`).toBe(before.step);
    expect(now.progress, `retheme keeps progress ${before.progress}`).toBeCloseTo(
      before.progress,
      6
    );
    expect(now.playback, 'paused run stays paused after retheme').toBe('paused');
    expectDark('mid-run retheme(dark)');
    [3, 5].forEach((i) =>
      expect(
        isDashed(i),
        `mid-run retheme(dark) of insert 25 on ${pictureOf(TOMBSTONED)} at stop 1: DEL bucket ${i} still dashed`
      ).toBe(true)
    );

    session.retheme(canvasThemes.light);
    expect(
      latest().inserts[0]?.slots,
      `second retheme(light) should also start from the pre-run slots ${pictureOf(TOMBSTONED)}`
    ).toEqual(TOMBSTONED);
    session.finish();
    expect(
      allShownValues(),
      `finishing the rethemed insert 25 shows ${pictureOf(after.slots)}`
    ).toEqual(after.slots.map(expectedValues));
    session.dispose();
  });
});
