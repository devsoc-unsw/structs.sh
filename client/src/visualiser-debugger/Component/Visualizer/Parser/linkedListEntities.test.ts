import { describe, expect, it } from 'vitest';
import { RecordedValue } from '../../../Types/programState';
import { buildNodesAndEdges } from './linkedListEntities';

// The text of a node. The user saw a node holding 0 drawn as `??`, as if its
// value could not be read.
const labelOf = (data: RecordedValue): string => {
  const { nodes } = buildNodesAndEdges(
    new Map([['0x10280', { uid: '0x10280', data, next: '0x0' }]]),
    new Map([['0x10280', { x: 0, y: 0 }]]),
    {}
  );
  return nodes[0].label;
};

describe('buildNodesAndEdges: the label of a node', () => {
  it.each<[string, RecordedValue, string]>([
    ['the int 0', 0, '0'],
    ['the double -0.0', -0, '0'],
    ['the int 5', 5, '5'],
    ['the int -5', -5, '-5'],
    ['a pointer', '0x10290', '0x10290'],
    ['NULL', '0x0', '0x0'],
    ['a string', '"hi"', '"hi"'],
  ])('writes %s', (what, data, label) => {
    expect(labelOf(data), `label of a node holding ${what}`).toBe(label);
  });

  it('writes ?? for a value that could not be read', () => {
    expect(labelOf(null), 'label of a node whose value is null').toBe('??');
  });
});
