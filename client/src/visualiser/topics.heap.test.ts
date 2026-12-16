import { describe, expect, it } from 'vitest';
import { findTopic, parseSharedInitial, shareLink, topics } from './topics';

const ORIGIN = 'https://structs.sh';

const heaps = () => {
  const topic = findTopic('heaps');
  if (!topic) throw new Error('findTopic("heaps") found no topic');
  return topic;
};

describe('the heaps topic', () => {
  it('comes right after hash tables, titled Heaps and run in crumbs.wasm', () => {
    const slugs = topics.map((topic) => topic.slug);
    expect(slugs.indexOf('heaps'), `topic order ${slugs.join(', ')}: heaps after hash-tables`).toBe(
      slugs.indexOf('hash-tables') + 1
    );
    expect(heaps().title, 'heaps topic title').toBe('Heaps');
    expect(heaps().requiresWasm, 'heaps topic requiresWasm').toBe(true);
  });

  it('labels insert, pop and both order switches for the narration', () => {
    expect(heaps().operations, 'heaps topic operation labels').toEqual({
      insert: 'Insert',
      pop: 'Pop',
      switchToMin: 'Switch to min-heap',
      switchToMax: 'Switch to max-heap',
    });
  });

  it('declares max and min as variants, each switched to by its own command', () => {
    const { variants } = heaps();
    expect(variants?.label, 'heaps variants label').toBe('Heap order');
    expect(
      variants?.options.map(({ value, label, command }) => `${value}:${label}:${command}`),
      'heaps variant options as value:label:command'
    ).toEqual(['max:Max-heap:switchToMax', 'min:Min-heap:switchToMin']);
  });

  it('reads the current variant from the heap state, and nothing from anything else', () => {
    const current = heaps().variants?.current;
    expect(current?.({ order: 'min', items: [1, 5, 3] }), 'current of a min-heap state').toBe(
      'min'
    );
    expect(current?.({ order: 'max', items: [] }), 'current of an empty max-heap state').toBe(
      'max'
    );
    expect(current?.({ order: 'min', items: [5, 1] }), 'current of a state that is no heap').toBe(
      undefined
    );
    expect(current?.([1, 2, 3]), 'current of a plain value list').toBe(undefined);
  });
});

describe('heap share links', () => {
  it('writes the order prefix and two digits per key, or the order alone when empty', () => {
    expect(shareLink('heaps', { order: 'min', items: [10, 30, 20] }, ORIGIN), 'min-heap link').toBe(
      `${ORIGIN}/visualiser/heaps/min-103020`
    );
    expect(shareLink('heaps', { order: 'max', items: [] }, ORIGIN), 'empty max-heap link').toBe(
      `${ORIGIN}/visualiser/heaps/max`
    );
  });

  it('opens a valid heap as it stands', () => {
    expect(parseSharedInitial('heaps', 'MIN-103020'), 'segment MIN-103020').toEqual({
      state: { kind: 'heap', state: { order: 'min', items: [10, 30, 20] } },
    });
  });

  it('inserts in order the keys of a link that is no heap of its order, or has no prefix', () => {
    expect(parseSharedInitial('heaps', 'min-503040'), 'segment min-503040').toEqual({
      state: { kind: 'insertInOrder', order: 'min', keys: [50, 30, 40] },
    });
    expect(parseSharedInitial('heaps', '103020'), 'segment 103020').toEqual({
      state: { kind: 'insertInOrder', order: 'max', keys: [10, 30, 20] },
    });
  });

  it('starts with random keys when the segment is missing or unreadable', () => {
    expect(parseSharedInitial('heaps', undefined), 'no segment').toBe(undefined);
    expect(parseSharedInitial('heaps', 'mid-10'), 'segment mid-10').toBe(undefined);
  });
});
