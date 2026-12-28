import { describe, expect, it } from 'vitest';
import { edgeRoute, roundedPath } from './edgeRoute';

describe('edgeRoute', () => {
  it('goes straight to a node on the right, from 64 after the first to 80 before the second', () => {
    expect(edgeRoute({ x: 200, y: 50 }, { x: 400, y: 50 }), 'level nodes').toEqual({
      kind: 'straight',
      points: [
        { x: 264, y: 50 },
        { x: 320, y: 50 },
      ],
    });
    const { points } = edgeRoute({ x: 0, y: 0 }, { x: 200, y: 150 });
    expect(points[0].x, 'towards (200, 150), 64 along (0.8, 0.6): x').toBeCloseTo(51.2);
    expect(points[0].y, 'towards (200, 150), 64 along (0.8, 0.6): y').toBeCloseTo(38.4);
    expect(points[1].x, '80 before (200, 150): x').toBeCloseTo(136);
    expect(points[1].y, '80 before (200, 150): y').toBeCloseTo(102);
  });

  it('goes back over the list to a node on the left, and comes down onto it', () => {
    expect(edgeRoute({ x: 600, y: 200 }, { x: 200, y: 50 }), 'to a node 400 left, higher').toEqual({
      kind: 'back',
      points: [
        { x: 664, y: 200 },
        { x: 700, y: 200 },
        { x: 700, y: -80 },
        { x: 200, y: -80 },
        { x: 200, y: -30 },
      ],
    });
  });

  it('loops round a node that points at itself', () => {
    const { kind, points } = edgeRoute({ x: 200, y: 50 }, { x: 200, y: 50 });
    expect(kind, 'a node to itself').toBe('back');
    expect(points[0], 'starts right of the node').toEqual({ x: 264, y: 50 });
    expect(points[points.length - 1], 'ends above it').toEqual({ x: 200, y: -30 });
  });
});

describe('roundedPath', () => {
  it('is drawn from its first point and rounds every corner', () => {
    const points = [
      { x: 10, y: 10 },
      { x: 50, y: 10 },
      { x: 50, y: 110 },
    ];
    expect(roundedPath(points, 20), '40 right, then 100 down').toBe(
      'M 0 0 L 20 0 Q 40 0 40 20 L 40 100'
    );
  });
});
