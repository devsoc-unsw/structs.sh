import { MIN_NODE_SPACING } from './constants';

export interface Point {
  x: number;
  y: number;
}

export const circularPositions = (indices: number[]): Map<number, Point> => {
  const map = new Map<number, Point>();
  if (!indices.length) return map;
  if (indices.length === 1) {
    map.set(indices[0], { x: 0, y: 0 });
    return map;
  }

  const radius = MIN_NODE_SPACING / (2 * Math.sin(Math.PI / indices.length));
  indices.forEach((id, i) => {
    const angle = (2 * Math.PI * i) / indices.length - Math.PI / 2;
    map.set(id, { x: radius * Math.cos(angle), y: radius * Math.sin(angle) });
  });
  return map;
};
