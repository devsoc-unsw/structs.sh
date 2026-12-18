import { expect, test } from '@playwright/test';
import { GraphPage } from '../support/graph-page';

const vertices = [2, 5, 9, 12, 17];
const path = ['2-5', '5-9', '9-12', '12-17'];
const cycle = ['2-5', '5-9', '5-12', '9-12', '12-17'];
const survivors = [2, 9, 12, 17];
const remaining = ['9-12', '12-17'];

function reachableFrom(start: number, edges: string[]) {
  const reached = new Set([start]);
  const pairs = edges.map(edge => edge.split('-').map(Number));
  for (const vertex of reached) {
    for (const [a, b] of pairs) {
      if (a === vertex) reached.add(b);
      if (b === vertex) reached.add(a);
    }
  }
  return [...reached].sort((a, b) => a - b);
}

test.describe('Graph editor', () => {
  test('adding and removing an undirected edge leaves every vertex in place', async ({ page }) => {
    const graph = new GraphPage(page);
    await graph.open(vertices, path);
    const before = await graph.drawing();
    await graph.run('addEdge', 5, 12);
    await graph.rewind();
    await graph.checkFrame('rewind add 5-12 hides just the new edge', vertices, path);
    await graph.next('doInsertEdge');
    expect(await graph.drawing(), 'add 5-12: one new edge, same centres').toEqual({ ...before, edges: cycle });

    await graph.run('deleteEdge', 12, 5);
    await graph.rewind();
    await graph.next('GraphIsAdjacent');
    await graph.checkFrame('delete 12-5 first highlights the existing 5-12 edge', vertices, cycle, [], ['5-12']);
    await graph.next('doRemoveEdge');
    await graph.checkFrame('delete 12-5 fades only that edge', vertices, path);
    expect(await graph.drawing(), 'deleting the reverse pair restores the original graph').toEqual(before);
  });

  test('deleting a vertex fades all its edges together before removing it and moving the survivors', async ({ page }) => {
    const graph = new GraphPage(page);
    await graph.open(vertices, cycle);
    const before = await graph.drawing();
    await graph.run('delete', 5);
    await graph.rewind();
    await graph.next('for (');
    await graph.checkFrame('delete 5: highlight 5 with all edges still present', vertices, cycle, [5]);
    await graph.next('GraphRemoveEdge');
    await graph.checkFrame('delete 5: all three incident edges fade in one step', vertices, remaining, [5]);
    await graph.next('freeAdjList');
    await graph.checkFrame('delete 5: vertex disappears before relayout', survivors, remaining);
    expect((await graph.drawing()).centres, 'delete 5: survivors still at their original positions').toEqual(
      before.centres.filter(([label]) => label !== 5),
    );
    await graph.next('nV--');
    await graph.checkCircle('delete 5: vertex 2 stays isolated and survivors move onto a new circle', survivors, remaining);
    await graph.rewind();
    await expect.poll(() => graph.drawing(), { message: 'rewind delete 5 restores all vertices and edges' }).toEqual(before);
    await graph.finish();
    await graph.run('insert', 5);
    await graph.rewind();
    await graph.next('= NULL');
    await graph.checkCircle('insert 5: relayout without restoring deleted edges', vertices, remaining);
    await graph.next();
    await graph.checkFrame('insert 5: highlight the new vertex', vertices, remaining, [5]);
    await graph.finish();
    expect(await graph.drawing(), 'insert 5: reset its colour and leave it isolated').toEqual({ ...before, edges: remaining });
  });

  test('deleting an isolated vertex skips the edge fade', async ({ page }) => {
    const graph = new GraphPage(page);
    await graph.open(survivors, remaining);
    const before = await graph.drawing();
    await graph.run('delete', 2);
    await graph.rewind();
    await graph.next('for (');
    await graph.checkFrame('delete isolated 2: highlight the vertex', survivors, remaining, [2]);
    await graph.next('freeAdjList');
    await graph.checkFrame('delete isolated 2: the next step removes it', [9, 12, 17], remaining);
    await graph.next('nV--');
    await graph.checkCircle('delete isolated 2: final layout', [9, 12, 17], remaining);
    await graph.rewind();
    await expect.poll(() => graph.drawing(), { message: 'rewind restores isolated vertex 2' }).toEqual(before);
  });

  test('at 20 vertices edges remain editable and deleting a vertex makes room for another', async ({ page }) => {
    const graph = new GraphPage(page);
    const full = Array.from({ length: 20 }, (_, i) => i + 1);
    await graph.open(full, ['1-20']);
    const before = await graph.drawing();
    await graph.run('addEdge', 20, 10);
    await graph.finish();
    await graph.checkFrame('add 20-10 at capacity', full, ['1-20', '10-20']);
    await graph.run('deleteEdge', 10, 20);
    await graph.finish();
    expect(await graph.drawing(), 'remove 10-20 at capacity without moving any vertex').toEqual(before);
    await graph.run('delete', 20);
    await graph.finish();
    await graph.checkCircle('delete 20 removes its edge and leaves 19 vertices', full.slice(0, 19), []);
    await graph.run('insert', 99);
    await graph.finish();
    await graph.checkCircle('insert 99 brings the count back to 20', [...full.slice(0, 19), 99], []);
  });

  test('invalid edits preserve sparse labels and every edge', async ({ page }) => {
    const graph = new GraphPage(page);
    await graph.open(vertices, path);
    const before = await graph.drawing();
    for (const [command, ...args] of [
      ['insert', 5], ['delete', 8], ['addEdge', 5, 5], ['addEdge', 9, 5],
      ['addEdge', 5, 8], ['deleteEdge', 8, 5], ['deleteEdge', 2, 17],
    ] as const) {
      await graph.run(command, ...args);
      await graph.finish();
      expect(await graph.drawing(), `${command}(${args}): invalid edit should leave the drawing unchanged`).toEqual(before);
    }
  });

  test('New makes a connected simple graph and Clear lets the user choose labels', async ({ page }) => {
    const graph = new GraphPage(page);
    await graph.open([], []);
    await graph.createNew();
    const { labels, edges } = await graph.drawing();
    expect(labels.length, 'New: at least one distinct label after deduplication').toBeGreaterThan(0);
    expect(labels.length, 'New: at most twelve random draws').toBeLessThanOrEqual(12);
    expect(new Set(labels).size, 'New: every label is unique').toBe(labels.length);
    expect(new Set(edges).size, 'New: no duplicate undirected edges').toBe(edges.length);
    for (const edge of edges) {
      const [a, b] = edge.split('-').map(Number);
      expect(a, `New: ${edge} has distinct ends`).not.toBe(b);
    }
    expect(reachableFrom(labels[0], edges), 'New: every vertex is reachable from the first').toEqual(labels);
    await graph.checkCircle('New places the generated labels clockwise', labels, edges);
    await graph.clear();
    await graph.checkFrame('Clear removes all nodes and edges', [], []);
    await graph.run('insert', 0);
    await graph.finish();
    await graph.checkCircle('first manual label 0', [0], []);
    await graph.run('insert', 99);
    await graph.finish();
    await graph.checkCircle('manual labels 0 and 99 remain unchanged', [0, 99], []);
  });
});
