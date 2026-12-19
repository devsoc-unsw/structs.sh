import { describe, expect, it } from 'vitest';
import { circularPositions } from '../util/util';
import Graph from './Graph';

function graphWith(...vertices: number[]) {
  const graph = new Graph();
  vertices.forEach((vertex) => graph.insert(vertex));
  return graph;
}

describe('undirected graph', () => {
  it('stores one edge in both adjacency lists and accepts removal from either end', () => {
    const graph = graphWith(99, 0, 5);
    expect(graph.addEdge(99, 0), 'connect 99 and 0').toBe(true);
    expect(graph.addEdge(0, 99), 'reverse duplicate').toBe(false);
    expect(graph.insert(99), 'duplicate vertex with an edge').toBe(false);
    expect(graph.neighbours(0), 'neighbours of 0').toEqual([99]);
    expect(graph.neighbours(99), 'neighbours of 99').toEqual([0]);
    expect(graph.edges, 'report reverse pair once').toEqual([[0, 99]]);
    expect(graph.deleteEdge(0, 99), 'remove from opposite end').toBe(true);
    expect(graph.neighbours(99), 'reverse adjacency cleared').toEqual([]);
    expect(graph.neighbours(0), 'forward adjacency cleared').toEqual([]);
    expect(graph.vertices, 'remove edge keeps isolated vertices').toEqual([0, 5, 99]);
  });

  it('removes every incident edge and leaves sparse labels intact on reinsertion', () => {
    const graph = graphWith(17, 9, 12, 2, 5);
    graph.addEdge(2, 5);
    graph.addEdge(5, 9);
    graph.addEdge(9, 12);
    graph.addEdge(12, 17);
    graph.addEdge(5, 12);
    graph.delete(5);
    expect(graph.vertices, 'delete 5 keeps isolated 2').toEqual([2, 9, 12, 17]);
    expect(graph.edges, 'delete 5 keeps edges among survivors').toEqual([
      [9, 12],
      [12, 17],
    ]);
    graph.insert(5);
    expect(graph.neighbours(5), 'reusing label 5 starts isolated').toEqual([]);
    expect(graph.neighbours(2), 'vertex 2 remains isolated').toEqual([]);
  });

  it('rejects missing vertices, missing edges and self-loops without partial mutations', () => {
    const graph = graphWith(0, 5);
    expect(graph.addEdge(5, 5), 'self-loop at 5').toBe(false);
    expect(graph.addEdge(0, 8), 'missing endpoint 8').toBe(false);
    expect(graph.deleteEdge(5, 0), 'absent 0-5').toBe(false);
    expect(graph.delete(8), 'missing vertex 8').toBe(false);
    expect(graph.edges, 'no partial edges').toEqual([]);
    expect(graph.vertices, 'no implicit vertices').toEqual([0, 5]);
  });
});

describe('graph layout around the origin', () => {
  it('places a lone vertex at the centre and draws nothing for Clear', () => {
    expect(circularPositions([]).size, 'empty layout').toBe(0);
    expect(circularPositions([0]).get(0), 'single vertex 0').toEqual({ x: 0, y: 0 });
  });

  it('places two sparse labels opposite each other with 102 units between centres', () => {
    const positions = circularPositions([2, 17]);
    expect(positions.get(2), '2 starts at the top').toEqual({ x: expect.closeTo(0), y: -51 });
    expect(positions.get(17), '17 is directly below').toEqual({ x: expect.closeTo(0), y: 51 });
  });
});
