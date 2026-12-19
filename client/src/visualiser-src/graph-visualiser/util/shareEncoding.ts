export const GRAPH_CAPACITY = 20;

interface GraphData {
  vertices: number[];
  edges: [number, number][];
}

/** #871 stores the vertex count, every label (including isolated vertices), then endpoint pairs. */
export function readGraphData(data: unknown): GraphData | undefined {
  if (!Array.isArray(data)) return undefined;
  const count = data[0];
  if (!Number.isInteger(count) || count < 0 || count > GRAPH_CAPACITY) return undefined;
  const offset = 1 + count;
  const endpoints = data.length - offset;
  if (endpoints < 0 || endpoints % 2 || endpoints > count * (count - 1)) return undefined;
  if (!data.every((value) => Number.isSafeInteger(value) && value >= 0)) return undefined;

  const vertices: number[] = data.slice(1, offset);
  const labels = new Set(vertices);
  if (labels.size !== count) return undefined;
  const pairs = new Set<string>();
  const edges: [number, number][] = [];
  for (let i = offset; i < data.length; i += 2) {
    const a = data[i];
    const b = data[i + 1];
    if (a === b || !labels.has(a) || !labels.has(b)) return undefined;
    const pair = `${Math.min(a, b)}-${Math.max(a, b)}`;
    if (pairs.has(pair)) return undefined;
    pairs.add(pair);
    edges.push([a, b]);
  }
  return { vertices, edges };
}

export const graphShare = {
  encode(state: unknown): string | undefined {
    return Array.isArray(state) && readGraphData(state) ? state.join('-') : undefined;
  },
  decode(segment: string | undefined): { state: number[] } | undefined {
    if (!segment || !/^\d+(?:-\d+)*$/.test(segment)) return undefined;
    const state = segment.split('-').map(Number);
    return readGraphData(state) ? { state } : undefined;
  },
};
