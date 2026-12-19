import { describe, expect, it } from 'vitest';
import { findTopic } from './topics';

describe('Graphs share links', () => {
  const topic = findTopic('graphs');

  it('offers all four operations without waiting for wasm', () => {
    expect(topic?.operations, 'Graphs in the picker and header').toEqual({
      insert: 'Insert vertex',
      delete: 'Delete vertex',
      addEdge: 'Add edge',
      deleteEdge: 'Delete edge',
    });
    expect(topic?.requiresWasm, 'Graph commands run locally').toBeFalsy();
  });

  it('distinguishes Clear from opening a new random graph', () => {
    expect(topic?.share?.encode([0]), 'Clear followed by Copy link').toBe('0');
    expect(topic?.share?.decode('0'), 'explicit empty graph').toEqual({ state: [0] });
    expect(topic?.share?.decode(undefined), 'no saved state').toBeUndefined();
  });

  it('preserves zero, sparse labels and isolated vertices independently of edges', () => {
    const state = [4, 0, 2, 9, 123, 0, 9, 9, 123];
    const segment = topic?.share?.encode(state);
    expect(segment, 'saved graph with isolated vertex 2').toBe('4-0-2-9-123-0-9-9-123');
    expect(topic?.share?.decode(segment), 'reopening the saved graph').toEqual({ state });
  });

  it.each([
    ['missing count', ''],
    ['fractional count', '1.5-2'],
    ['truncated labels', '2-9'],
    ['too many vertices', [21, ...Array.from({ length: 21 }, (_, i) => i)].join('-')],
    ['repeated label', '2-9-9'],
    ['fractional label', '1-2.5'],
    ['negative label', '1--2'],
    ['unsafe label', '1-9007199254740992'],
    ['empty label', '1-'],
    ['trailing text', '1-2abc'],
    ['odd number of endpoints', '2-2-9-2'],
    ['unknown endpoint', '2-2-9-2-3'],
    ['self-loop', '2-2-9-2-2'],
    ['repeated edge', '3-2-9-12-2-9-2-9'],
    ['reversed duplicate', '3-2-9-12-2-9-9-2'],
  ])('rejects the entire graph for %s', (problem, segment) => {
    expect(topic?.share, 'Graphs must register a codec').toBeDefined();
    expect(topic?.share?.decode(segment), `${problem} in ${segment}`).toBeUndefined();
  });

  it('refuses to encode inconsistent data', () => {
    expect(topic?.share?.encode([2, 2, 9, 2, 3]), 'endpoint 3 is absent').toBeUndefined();
    expect(topic?.share?.encode([1, NaN]), 'invalid label').toBeUndefined();
  });
});
