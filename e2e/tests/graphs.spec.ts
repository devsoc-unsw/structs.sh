import { expect, test } from '../support/test';
import { cycle, path, remaining, survivors, vertices } from '../support/graph-example';
import { watchGraphMotion } from '../support/graph-motion';
import { GraphPage } from '../support/graph-page';
import { VisualiserStageView, WIDE } from '../support/stage-playback';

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
  test('adding and removing an undirected edge leaves every vertex in place', { tag: '@cross-browser' }, async ({ page }) => {
    const graph = new GraphPage(page);
    await graph.open(vertices, path);
    await graph.checkSelectedHover();
    const before = await graph.drawing();
    await graph.run('addEdge', 5, 12);
    await expect.poll(() => graph.shell.narration(), { message: 'Read both endpoints in the code panel' }).toBe('Add edge 5, 12');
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
    await graph.next('while (');
    await graph.checkFrame('delete 5: highlight 5 with all edges still present', vertices, cycle, [5]);
    await graph.next('GraphRemoveEdge(g, v, firstNeighbour(g, v))');
    await graph.checkFrame('delete 5: all three incident edges fade in one step', vertices, remaining, [5]);
    await graph.next('AdjMapRemove');
    await graph.checkFrame('delete 5: vertex disappears before relayout', survivors, remaining);
    expect((await graph.drawing()).centres, 'delete 5: survivors still at their original positions').toEqual(
      before.centres.filter(([label]) => label !== 5),
    );
    await graph.shell.transport.setSpeed(0.25);
    const frames = await watchGraphMotion(page, () => graph.next('nV--'));
    expect(frames.some(frame => frame.y9 > 0 && frame.y9 < 70),
      'delete 5: vertex 9 moves from y=70 to y=0 through an intermediate position').toBe(true);
    expect(frames.filter(frame => frame.edges.join() !== remaining.join()),
      'delete 5: edges 9-12 and 12-17 stay attached to both moving vertices on every frame').toEqual([]);
    await graph.shell.transport.setSpeed(1);
    await graph.checkCircle('delete 5: vertex 2 stays isolated and survivors move onto a new circle', survivors, remaining);
    await graph.shell.transport.stepBack();
    await graph.expectCode('AdjMapRemove');
    await graph.rewind();
    await expect.poll(() => graph.drawing(), { message: 'rewind delete 5 restores all vertices and edges' }).toEqual(before);
    await graph.finish();
    await graph.run('insert', 5);
    await graph.rewind();
    await graph.next('AdjMapSet');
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
    await graph.next('while (');
    await graph.checkFrame('delete isolated 2: highlight the vertex', survivors, remaining, [2]);
    await graph.next('AdjMapRemove');
    await graph.checkFrame('delete isolated 2: the next step removes it', [9, 12, 17], remaining);
    await graph.next('nV--');
    await graph.checkCircle('delete isolated 2: final layout', [9, 12, 17], remaining);
    await graph.rewind();
    await expect.poll(() => graph.drawing(), { message: 'rewind restores isolated vertex 2' }).toEqual(before);
  });

  test('at 20 vertices edges remain editable and deleting a vertex makes room for another', { tag: '@cross-browser' }, async ({ page }) => {
    const graph = new GraphPage(page);
    const full = Array.from({ length: 20 }, (_, i) => i + 1);
    await graph.open(full.slice(0, 19), ['1-19']);
    await graph.expectCapacity(false);
    await graph.run('insert', 20);
    await graph.finish();
    await graph.expectCapacity(true);
    await graph.tryInsertAtCapacity();
    await graph.checkCircle('Enter cannot add a 21st vertex', full, ['1-19']);
    await graph.run('deleteEdge', 1, 19);
    await graph.finish();
    await graph.run('addEdge', 1, 20);
    await graph.finish();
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
    await graph.expectCapacity(false);
    await graph.run('insert', 99);
    await graph.finish();
    await graph.checkCircle('insert 99 brings the count back to 20', [...full.slice(0, 19), 99], []);
    await graph.clear();
    await graph.expectCapacity(false);
    expect(await graph.shell.codeListing(), 'Clear drops the insertion timeline').toEqual([]);
  });

  test('invalid edits preserve sparse labels and every edge', async ({ page }) => {
    const graph = new GraphPage(page);
    await graph.open(vertices, path);
    const before = await graph.drawing();
    for (const [command, error, ...args] of [
      ['insert', 'Vertex 5 already exists.', 5],
      ['delete', 'Vertex 8 does not exist.', 8],
      ['addEdge', 'Choose two different vertices.', 5, 5],
      ['addEdge', '5 and 9 are already connected.', 9, 5],
      ['addEdge', 'Vertex 8 does not exist.', 5, 8],
      ['deleteEdge', 'Vertex 8 does not exist.', 8, 5],
      ['deleteEdge', '2 and 17 are not connected.', 2, 17],
    ] as const) {
      await graph.run(command, ...args);
      await graph.expectRejected(error, ...args);
      expect(await graph.drawing(), `${command}(${args}): invalid edit should leave the drawing unchanged`).toEqual(before);
    }
  });

  test('a rejected reverse pair preserves the last successful timeline', async ({ page }) => {
    const graph = new GraphPage(page);
    await graph.open(vertices, path);
    await graph.run('addEdge', 5, 12);
    await graph.finish();
    await graph.run('addEdge', 12, 5);
    await graph.expectRejected('5 and 12 are already connected.', 12, 5);
    expect(await graph.shell.narration(), 'The last valid command still owns the timeline').toBe('Add edge 5, 12');
    await graph.checkCircle('duplicate 12-5 keeps one edge', vertices, cycle);
    await graph.rewind();
    await graph.checkFrame('rewind still undoes the original edge', vertices, path);
    await graph.next('doInsertEdge');
    await graph.checkCircle('step forward still adds 5-12', vertices, cycle);
  });

  test('a paused deletion survives theme, speed and viewport changes and shares its result', async ({ page }) => {
    await page.setViewportSize(WIDE);
    const graph = new GraphPage(page);
    await graph.open(vertices, cycle);
    await graph.run('delete', 5);
    await graph.rewind();
    await graph.next('while (');
    const zoom = await graph.zoomIn();
    await new VisualiserStageView(page).switchTheme('dark', 'delete 5 at its first step');
    await graph.checkFrame('dark theme preserves deletion highlight', vertices, cycle, [5]);
    expect(await graph.diameter(), 'theme change preserves manual zoom').toBeCloseTo(zoom, 0);
    await graph.shell.transport.setSpeed(2);
    await page.setViewportSize({ width: 1024, height: 768 });
    await graph.expectCode('while (');
    await graph.next('GraphRemoveEdge(g, v, firstNeighbour(g, v))');
    await graph.checkFrame('resize and speed change preserve step order', vertices, remaining, [5]);
    await graph.checkShared(survivors, remaining);
    const frames = await watchGraphMotion(page, async () => {
      await graph.shell.transport.seek(0.85, 'scrub to relayout after deleting 5');
      await expect.poll(() => graph.shell.progress(), { message: 'scrub forward to relayout' }).toBeCloseTo(85, -1);
      await graph.expectCode('nV--');
    });
    expect(frames.at(-1)?.edges, 'delete 5 at 85%: both surviving edges meet the paused vertices').toEqual(remaining);
    const scrubbed = await graph.drawing();
    expect(scrubbed.labels, 'delete 5 at 85%: only the four survivors are visible').toEqual(survivors);
    const y9 = scrubbed.centres.find(([label]) => label === 9)?.[2];
    expect(y9, 'delete 5 at 85%: vertex 9 has left its old position').toBeLessThan(70);
    expect(y9, 'delete 5 at 85%: vertex 9 has not reached the new circle').toBeGreaterThan(0);
    await graph.shell.transport.seek(0.1, 'scrub back before removing any edges');
    await graph.checkFrame('scrubbing back reveals all edges', vertices, cycle, [5]);
    await graph.finish();
    await graph.checkCircle('saved result matches the end of the animation', survivors, remaining);
    await graph.checkShared(survivors, remaining);
  });

  test('empty and isolated snapshots survive opening a copied link and reloading', async ({ page }) => {
    const graph = new GraphPage(page);
    await graph.open([0], []);
    await graph.checkShared([0], []);
    await graph.clear();
    expect((await graph.drawing()).labels, 'Clear removes isolated vertex 0').toEqual([]);
    await graph.checkShared([], []);
  });

  test('more than two digits are accepted in each vertex field, unsafe integers are rejected', async ({ page }) => {
    const graph = new GraphPage(page);
    await graph.open([123], []);
    await graph.run('insert', 456);
    await graph.finish();
    await graph.run('addEdge', 456, 123);
    await graph.finish();
    const before = await graph.drawing();
    await graph.checkCircle('sparse three-digit labels and edge', [123, 456], ['123-456']);
    const unsafe = Number.MAX_SAFE_INTEGER + 1;
    for (const [command, ...args] of [
      ['insert', unsafe],
      ['delete', unsafe],
      ['addEdge', unsafe, 123],
      ['addEdge', 123, unsafe],
      ['deleteEdge', unsafe, 456],
      ['deleteEdge', 456, unsafe],
    ] as const) {
      await graph.run(command, ...args);
      await graph.expectRejected('Vertex labels must be non-negative safe integers.', ...args);
      expect(await graph.drawing(), `${command}(${args}): reject unsafe labels without changing the graph`).toEqual(before);
    }
  });

  test('phone keypad edits the second endpoint, Enter runs and Fit shows all 20 labels', { tag: '@cross-browser' }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const graph = new GraphPage(page);
    const full = Array.from({ length: 20 }, (_, i) => i);
    await graph.open(full, []);
    await graph.enterEndpoints();
    await expect.poll(() => graph.shell.drawingInView(), { message: 'Enter reveals the drawing on a phone' }).toBe(1);
    await graph.finish();
    await graph.checkCircle('Enter adds the keypad pair 0-12', full, ['0-12']);
    await graph.zoomIn();
    const fitted = await graph.fit();
    expect(await graph.fit(), 'Fitting the same 20 vertices again preserves the vertex diameter').toBeCloseTo(fitted, 1);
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
    await graph.createNew();
    expect(await graph.shell.codeListing(), 'New drops the insertion timeline').toEqual([]);
  });
});
