export default class Graph {
  private adjacency = new Map<number, number[]>();

  public insert(vertex: number): boolean {
    if (this.adjacency.has(vertex)) return false;

    this.adjacency.set(vertex, []);
    return true;
  }

  public delete(vertex: number): boolean {
    const neighbours = this.adjacency.get(vertex);
    if (neighbours === undefined) return false;

    neighbours.forEach((w) => {
      this.adjacency.set(
        w,
        (this.adjacency.get(w) ?? []).filter((x) => x !== vertex)
      );
    });

    this.adjacency.delete(vertex);
    return true;
  }

  public addEdge(a: number, b: number): boolean {
    if (a === b) return false;

    const neighboursA = this.adjacency.get(a);
    const neighboursB = this.adjacency.get(b);
    if (neighboursA === undefined || neighboursB === undefined) return false;

    if (neighboursA.includes(b)) return false;

    neighboursA.push(b);
    neighboursB.push(a);
    return true;
  }

  public deleteEdge(a: number, b: number): boolean {
    if (a === b) {
      return false;
    }

    const neighboursA = this.adjacency.get(a);
    const neighboursB = this.adjacency.get(b);

    if (neighboursA === undefined || neighboursB === undefined) return false;
    if (!neighboursA.includes(b)) return false;

    this.adjacency.set(
      a,
      neighboursA.filter((x) => x !== b)
    );
    this.adjacency.set(
      b,
      neighboursB.filter((x) => x !== a)
    );

    return true;
  }

  public has(vertex: number): boolean {
    return this.adjacency.has(vertex);
  }

  public neighbours(vertex: number): number[] {
    return [...(this.adjacency.get(vertex) ?? [])].sort((x, y) => x - y);
  }

  public get vertices(): number[] {
    return Array.from(this.adjacency.keys()).sort((a, b) => a - b);
  }

  public get edges(): [number, number][] {
    const out: [number, number][] = [];
    this.vertices.forEach((v) => {
      this.neighbours(v).forEach((w) => {
        if (v < w) out.push([v, w]);
      });
    });
    return out;
  }
}
