import { describe, expect, test } from 'vitest';
import type { HashSlot, HashStep } from '@/Services/challenges/challenges';
import {
  INITIAL_VISUAL_STATE,
  advanceVisualState,
  pointerForStep,
  slotRoleAt,
  targetForStep,
  transitionPointer,
} from './visualState';

const EMPTY: HashSlot = { kind: 'empty' };
const TOMB: HashSlot = { kind: 'tombstone' };
const occ = (key: number): HashSlot => ({ kind: 'occupied', key });

describe('visualState helpers', () => {
  test('pointerForStep maps all 8 HashStep variants', () => {
    const cases: [HashStep, ReturnType<typeof pointerForStep>][] = [
      [{ kind: 'computeHash', key: 21, capacity: 11, index: 10 }, { status: 'hidden' }],
      [{ kind: 'notFound', key: 21 }, { status: 'hidden' }],
      [{ kind: 'tableFull', key: 21 }, { status: 'hidden' }],
      [
        { kind: 'probe', index: 4, slot: EMPTY, probeNumber: 2, firstTombstone: 2 },
        { status: 'shown', index: 4, role: 'probe' },
      ],
      [
        { kind: 'place', key: 45, index: 2, replacedTombstone: true },
        { status: 'shown', index: 2, role: 'success' },
      ],
      [
        { kind: 'found', key: 34, index: 3 },
        { status: 'shown', index: 3, role: 'success' },
      ],
      [
        { kind: 'alreadyPresent', key: 23, index: 2 },
        { status: 'shown', index: 2, role: 'success' },
      ],
      [
        { kind: 'markTombstone', key: 23, index: 2 },
        { status: 'shown', index: 2, role: 'danger' },
      ],
    ];
    cases.forEach(([step, expected]) => {
      expect(pointerForStep(step)).toEqual(expected);
    });
  });

  test('targetForStep remembers firstTombstone only on subsequent probes', () => {
    expect(
      targetForStep({ kind: 'probe', index: 2, slot: TOMB, probeNumber: 2, firstTombstone: 2 })
    ).toEqual({ status: 'none' });
    expect(
      targetForStep({ kind: 'probe', index: 3, slot: occ(34), probeNumber: 3, firstTombstone: 2 })
    ).toEqual({ status: 'remembered', index: 2 });
    expect(targetForStep({ kind: 'place', key: 45, index: 2, replacedTombstone: true })).toEqual({
      status: 'none',
    });
  });

  test('transitionPointer covers all 6 transition kinds', () => {
    expect(transitionPointer({ status: 'hidden' }, { status: 'hidden' })).toEqual({ kind: 'none' });
    expect(
      transitionPointer({ status: 'hidden' }, { status: 'shown', index: 1, role: 'probe' })
    ).toEqual({ kind: 'appear', index: 1, role: 'probe' });
    expect(
      transitionPointer({ status: 'shown', index: 1, role: 'probe' }, { status: 'hidden' })
    ).toEqual({ kind: 'hide' });
    expect(
      transitionPointer(
        { status: 'shown', index: 2, role: 'probe' },
        { status: 'shown', index: 2, role: 'probe' }
      )
    ).toEqual({ kind: 'none' });
    expect(
      transitionPointer(
        { status: 'shown', index: 2, role: 'probe' },
        { status: 'shown', index: 2, role: 'danger' }
      )
    ).toEqual({ kind: 'recolor', role: 'danger' });
    expect(
      transitionPointer(
        { status: 'shown', index: 1, role: 'probe' },
        { status: 'shown', index: 2, role: 'probe' }
      )
    ).toEqual({ kind: 'slide', index: 2, role: 'probe', colorChanged: false });
    expect(
      transitionPointer(
        { status: 'shown', index: 1, role: 'probe' },
        { status: 'shown', index: 2, role: 'success' }
      )
    ).toEqual({ kind: 'slide', index: 2, role: 'success', colorChanged: true });
    expect(
      transitionPointer(
        { status: 'shown', index: 10, role: 'probe' },
        { status: 'shown', index: 0, role: 'probe' }
      )
    ).toEqual({ kind: 'snap', index: 0, role: 'probe' });
    expect(
      transitionPointer(
        { status: 'shown', index: 4, role: 'probe' },
        { status: 'shown', index: 2, role: 'success' }
      )
    ).toEqual({ kind: 'snap', index: 2, role: 'success' });
  });
});

describe('advanceVisualState sequences', () => {
  test('insert reusing a remembered tombstone exercises slot role transitions and jump-back snap', () => {
    let state = INITIAL_VISUAL_STATE;

    const hash = advanceVisualState(state, {
      kind: 'computeHash',
      key: 45,
      capacity: 11,
      index: 1,
    });
    expect(hash.pointerTransition).toEqual({ kind: 'none' });
    expect(hash.wrapTransition).toBe('unchanged');
    expect(hash.slotChanges).toEqual([]);
    expect(hash.next.start).toBe(1);
    state = hash.next;

    const probe1 = advanceVisualState(state, {
      kind: 'probe',
      index: 1,
      slot: occ(12),
      probeNumber: 1,
      firstTombstone: null,
    });
    expect(probe1.pointerTransition).toEqual({ kind: 'appear', index: 1, role: 'probe' });
    expect(probe1.slotChanges).toEqual([
      { index: 1, prev: { kind: 'idle' }, next: { kind: 'active', role: 'probe' } },
    ]);
    expect(probe1.next.lastProbed).toEqual({ status: 'probed', slot: occ(12) });
    state = probe1.next;

    const probe2 = advanceVisualState(state, {
      kind: 'probe',
      index: 2,
      slot: TOMB,
      probeNumber: 2,
      firstTombstone: 2,
    });
    expect(probe2.pointerTransition).toEqual({
      kind: 'slide',
      index: 2,
      role: 'probe',
      colorChanged: false,
    });
    expect(probe2.slotChanges).toEqual([
      { index: 1, prev: { kind: 'active', role: 'probe' }, next: { kind: 'idle' } },
      { index: 2, prev: { kind: 'idle' }, next: { kind: 'active', role: 'probe' } },
    ]);
    state = probe2.next;

    const probe3 = advanceVisualState(state, {
      kind: 'probe',
      index: 3,
      slot: occ(34),
      probeNumber: 3,
      firstTombstone: 2,
    });
    expect(probe3.pointerTransition).toEqual({
      kind: 'slide',
      index: 3,
      role: 'probe',
      colorChanged: false,
    });
    expect(probe3.slotChanges).toEqual([
      { index: 2, prev: { kind: 'active', role: 'probe' }, next: { kind: 'target' } },
      { index: 3, prev: { kind: 'idle' }, next: { kind: 'active', role: 'probe' } },
    ]);
    expect(slotRoleAt(probe3.next, 2)).toEqual({ kind: 'target' });
    state = probe3.next;

    const probe4 = advanceVisualState(state, {
      kind: 'probe',
      index: 4,
      slot: EMPTY,
      probeNumber: 4,
      firstTombstone: 2,
    });
    expect(probe4.slotChanges).toEqual([
      { index: 3, prev: { kind: 'active', role: 'probe' }, next: { kind: 'idle' } },
      { index: 2, prev: { kind: 'target' }, next: { kind: 'target' } },
      { index: 4, prev: { kind: 'idle' }, next: { kind: 'active', role: 'probe' } },
    ]);
    state = probe4.next;

    const placed = advanceVisualState(state, {
      kind: 'place',
      key: 45,
      index: 2,
      replacedTombstone: true,
    });
    expect(placed.pointerTransition).toEqual({ kind: 'snap', index: 2, role: 'success' });
    expect(placed.slotChanges).toEqual([
      { index: 4, prev: { kind: 'active', role: 'probe' }, next: { kind: 'idle' } },
      { index: 2, prev: { kind: 'target' }, next: { kind: 'active', role: 'success' } },
    ]);
  });

  test('wrap probe transitions wrap show and hide and target -> idle on alreadyPresent', () => {
    let state = advanceVisualState(INITIAL_VISUAL_STATE, {
      kind: 'computeHash',
      key: 21,
      capacity: 11,
      index: 10,
    }).next;

    const probe10 = advanceVisualState(state, {
      kind: 'probe',
      index: 10,
      slot: TOMB,
      probeNumber: 1,
      firstTombstone: 10,
    });
    expect(probe10.wrapTransition).toBe('unchanged');
    state = probe10.next;

    const wrapProbe = advanceVisualState(state, {
      kind: 'probe',
      index: 0,
      slot: occ(21),
      probeNumber: 2,
      firstTombstone: 10,
    });
    expect(wrapProbe.wrapTransition).toBe('show');
    expect(wrapProbe.pointerTransition).toEqual({ kind: 'snap', index: 0, role: 'probe' });
    expect(wrapProbe.slotChanges).toEqual([
      { index: 10, prev: { kind: 'active', role: 'probe' }, next: { kind: 'target' } },
      { index: 0, prev: { kind: 'idle' }, next: { kind: 'active', role: 'probe' } },
    ]);
    state = wrapProbe.next;

    const duplicate = advanceVisualState(state, { kind: 'alreadyPresent', key: 21, index: 0 });
    expect(duplicate.wrapTransition).toBe('hide');
    expect(duplicate.pointerTransition).toEqual({ kind: 'recolor', role: 'success' });
    expect(duplicate.slotChanges).toEqual([
      {
        index: 0,
        prev: { kind: 'active', role: 'probe' },
        next: { kind: 'active', role: 'success' },
      },
      { index: 10, prev: { kind: 'target' }, next: { kind: 'idle' } },
    ]);
  });

  test('notFound preserves lastProbed from the final probe and hides pointer', () => {
    let state = advanceVisualState(INITIAL_VISUAL_STATE, {
      kind: 'computeHash',
      key: 99,
      capacity: 11,
      index: 0,
    }).next;
    state = advanceVisualState(state, {
      kind: 'probe',
      index: 0,
      slot: EMPTY,
      probeNumber: 1,
      firstTombstone: null,
    }).next;

    const miss = advanceVisualState(state, { kind: 'notFound', key: 99 });
    expect(miss.pointerTransition).toEqual({ kind: 'hide' });
    expect(miss.next.lastProbed).toEqual({ status: 'probed', slot: EMPTY });
    expect(miss.slotChanges).toEqual([
      { index: 0, prev: { kind: 'active', role: 'probe' }, next: { kind: 'idle' } },
    ]);
  });
});
