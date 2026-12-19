import { SVG, Svg, Line } from '@svgdotjs/svg.js';
import GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import type { NodeDrawing } from '@/visualiser-src/common/GenericGraphicalTreeNode';
import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { getPointerStartEndCoordinates, injectIds } from '@/visualiser-src/common/helpers';
import { generateNumbers } from '@/visualiser-src/common/RandomNumGenerator';
import { lineStyle } from '@/visualiser-src/common/settings';
import { Documentation } from '@/visualiser-src/common/typedefs';
import Graph from './Graph';
import GraphAnimationProducer from '../animation-producer/GraphAnimationProducer';
import {
  addEdgeCodeSnippet,
  deleteCodeSnippet,
  deleteEdgeCodeSnippet,
  insertCodeSnippet,
} from '../util/codeSnippets';
import { GRAPH_CAPACITY, readGraphData } from '../util/shareEncoding';
import { circularPositions } from '../util/util';

export default class GraphicalGraph extends GraphicalDataStructure {
  private readonly operations = injectIds({
    insert: {
      args: ['vertex'],
      argLabels: ['Vertex'],
      description: 'Insert a vertex with the given number.',
    },
    delete: {
      args: ['vertex'],
      argLabels: ['Vertex'],
      description: 'Delete a vertex and every edge touching it.',
    },
    addEdge: {
      args: ['nodeA', 'nodeB'],
      argLabels: ['Vertex A', 'Vertex B'],
      description: 'Add an edge between two vertices.',
    },
    deleteEdge: {
      args: ['nodeA', 'nodeB'],
      argLabels: ['Vertex A', 'Vertex B'],
      description: 'Delete the edge between two vertices.',
    },
  });

  private model = new Graph();

  private readonly svgNodes = new Map<number, NodeDrawing>();

  private readonly svgEdges = new Map<string, Line>();

  private readonly canvas = SVG(getCanvasTarget().canvas) as Svg;

  public get documentation(): Documentation {
    return {
      ...this.operations,
      insert: {
        ...this.operations.insert,
        menu: this.svgNodes.size >= GRAPH_CAPACITY ? 'disabled' : 'shown',
      },
    };
  }

  public validateOperation(command: string, args: string[]): string {
    const labels = args.map(Number);
    if (!labels.every((label) => Number.isSafeInteger(label) && label >= 0)) {
      return 'Vertex labels must be non-negative safe integers.';
    }
    const [a, b] = labels;
    if (command === 'insert') {
      if (this.model.has(a)) return `Vertex ${a} already exists.`;
      if (this.svgNodes.size >= GRAPH_CAPACITY)
        return `A graph can have at most ${GRAPH_CAPACITY} vertices.`;
      return '';
    }

    const missing = labels.find((label) => !this.model.has(label));
    if (missing !== undefined) return `Vertex ${missing} does not exist.`;
    if (command === 'delete') return '';
    if (a === b) return 'Choose two different vertices.';

    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const connected = this.model.neighbours(lo).includes(hi);
    if (command === 'addEdge' && connected) return `${lo} and ${hi} are already connected.`;
    if (command === 'deleteEdge' && !connected) return `${lo} and ${hi} are not connected.`;
    return '';
  }

  private edgeKey(a: number, b: number): string {
    return `${Math.min(a, b)}-${Math.max(a, b)}`;
  }

  private createEdge(a: number, b: number): Line {
    const from = this.svgNodes.get(Math.min(a, b))!;
    const to = this.svgNodes.get(Math.max(a, b))!;
    const points = getPointerStartEndCoordinates(from.x, from.y, to.x, to.y, false);
    const edge = this.canvas.line().plot(points).attr(lineStyle).back();
    this.svgEdges.set(this.edgeKey(a, b), edge);
    return edge;
  }

  private positionNodes(): void {
    circularPositions(this.model.vertices).forEach(({ x, y }, vertex) => {
      const node = this.svgNodes.get(vertex)!;
      node.x = x;
      node.y = y;
    });
  }

  private relayout(producer: GraphAnimationProducer, line: number, added?: NodeDrawing): void {
    this.positionNodes();
    producer.highlightCode(line);
    producer.applyLayout(this.svgNodes.values(), added);
    this.model.edges.forEach(([a, b]) => {
      const edge = this.svgEdges.get(this.edgeKey(a, b))!;
      producer.updateLine(edge, this.svgNodes.get(a)!, this.svgNodes.get(b)!, false);
    });
    producer.finishSequence();
  }

  public insert(vertex: number): GraphAnimationProducer {
    const producer = new GraphAnimationProducer(insertCodeSnippet);
    if (this.svgNodes.size >= GRAPH_CAPACITY || !this.model.insert(vertex)) return producer;
    const node = GraphicalBSTNode.vertex(vertex);
    this.svgNodes.set(vertex, node);
    this.relayout(producer, 3, node);
    producer.doAnimation(producer.highlightNode, node);
    producer.doAnimationWithoutTimestamp(producer.unhighlightNode, node);
    return producer;
  }

  public delete(vertex: number): GraphAnimationProducer {
    const producer = new GraphAnimationProducer(deleteCodeSnippet);
    const node = this.svgNodes.get(vertex);
    if (!node) return producer;
    producer.doAnimationAndHighlight(2, producer.highlightNode, node, canvasTheme.danger);
    const neighbours = this.model.neighbours(vertex);
    if (neighbours.length) {
      producer.highlightCode(3);
      neighbours.forEach((neighbour) => {
        const key = this.edgeKey(vertex, neighbour);
        producer.hideLine(this.svgEdges.get(key)!);
        this.svgEdges.delete(key);
      });
      producer.finishSequence();
    }
    producer.doAnimationAndHighlight(5, producer.freeNode, node);
    this.model.delete(vertex);
    this.svgNodes.delete(vertex);
    this.relayout(producer, 6);
    return producer;
  }

  public addEdge(nodeA: number, nodeB: number): GraphAnimationProducer {
    const producer = new GraphAnimationProducer(addEdgeCodeSnippet);
    if (!this.model.addEdge(nodeA, nodeB)) return producer;
    producer.doAnimationAndHighlight(3, producer.showLine, this.createEdge(nodeA, nodeB));
    return producer;
  }

  public deleteEdge(nodeA: number, nodeB: number): GraphAnimationProducer {
    const producer = new GraphAnimationProducer(deleteEdgeCodeSnippet);
    if (!this.model.deleteEdge(nodeA, nodeB)) return producer;
    const key = this.edgeKey(nodeA, nodeB);
    const edge = this.svgEdges.get(key)!;
    producer.doAnimationAndHighlight(
      2,
      producer.highlightLine,
      edge,
      undefined,
      false,
      canvasTheme.danger
    );
    producer.doAnimationAndHighlight(3, producer.hideLine, edge);
    this.svgEdges.delete(key);
    return producer;
  }

  private buildGraph(vertices: number[], edges: [number, number][]): void {
    this.canvas.clear();
    this.model = new Graph();
    this.svgNodes.clear();
    this.svgEdges.clear();
    vertices.forEach((vertex) => {
      this.model.insert(vertex);
      this.svgNodes.set(vertex, GraphicalBSTNode.vertex(vertex));
    });
    this.positionNodes();
    this.svgNodes.forEach(({ nodeTarget, textTarget, x, y }) => {
      nodeTarget.center(x, y).opacity(1);
      textTarget.center(x, y).opacity(1);
    });
    edges.forEach(([a, b]) => {
      if (this.model.addEdge(a, b)) this.createEdge(a, b).opacity(1);
    });
  }

  public generate(): void {
    const vertices = generateNumbers();
    if (vertices.length === 0) return;

    const order = [...vertices];
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }

    const edgeSet = new Set<string>();
    const edges: [number, number][] = [];
    for (let i = 1; i < order.length; i += 1) {
      const parent = order[Math.floor(Math.random() * i)];
      const child = order[i];
      edgeSet.add(this.edgeKey(parent, child));
      edges.push([parent, child]);
    }

    for (let i = 0; i < vertices.length; i += 1) {
      for (let j = i + 1; j < vertices.length; j += 1) {
        const a = vertices[i];
        const b = vertices[j];
        const key = this.edgeKey(a, b);
        if (!edgeSet.has(key) && Math.random() < 0.15) {
          edgeSet.add(key);
          edges.push([a, b]);
        }
      }
    }

    this.buildGraph(vertices, edges);
  }

  public get data(): number[] {
    const { vertices, edges } = this.model;
    return [vertices.length, ...vertices, ...edges.flat()];
  }

  public load(data: number[]): void {
    const graph = readGraphData(data);
    if (graph) this.buildGraph(graph.vertices, graph.edges);
  }
}
