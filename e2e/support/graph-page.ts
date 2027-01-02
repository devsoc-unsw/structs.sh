import { expect, type Page } from '@playwright/test';
import { graphData } from './graph-example';
import { readGraph } from './graph-view';
import { DetailedVisualiserPage } from './visualiser-details';
import { StageGeometry } from './stage-geometry';

type Operation = 'insert' | 'delete' | 'addEdge' | 'deleteEdge';

const codeLines = {
  AdjMapSet: 3,
  'while (': 2,
  'GraphRemoveEdge(g, v, firstNeighbour(g, v))': 3,
  AdjMapRemove: 5,
  'nV--': 6,
  doInsertEdge: 3,
  GraphIsAdjacent: 2,
  doRemoveEdge: 3,
};

/** The shared controls drive playback. Only this class knows the graph snapshot and drawing format. */
export class GraphPage {
  readonly shell: DetailedVisualiserPage;

  constructor(private readonly page: Page) {
    this.shell = new DetailedVisualiserPage(page);
  }

  async open(labels: number[], edges: string[]) {
    const data = graphData(labels, edges);
    await this.shell.open('graphs', data.join('-'));
    await this.checkCircle('open saved graph', labels, edges);
  }

  async run(command: Operation, ...args: number[]) {
    await this.shell.run(command, ...args);
  }

  async checkSelectedHover() {
    const operations = this.page.getByRole('radiogroup', { name: 'Operations' });
    const selected = operations.getByRole('radio', { checked: true });
    const background = await selected.evaluate(button => getComputedStyle(button).backgroundColor);
    const add = operations.getByRole('radio', { name: 'Add edge', exact: true });
    await add.click();
    await expect(add, 'Click selects Add edge').toBeChecked();
    await expect(add, 'Add edge retains the selected background under the pointer').toHaveCSS('background-color', background);
  }

  async expectRejected(message: string, ...values: number[]) {
    const region = this.page.getByRole('region', { name: 'Operations' });
    await expect(region.getByRole('status'), `Rejected ${values.join(', ')}`).toHaveText(message);
    for (const [index, value] of values.entries()) {
      await expect(region.getByRole('textbox').nth(index), `Keep rejected argument ${value} editable`).toHaveValue(String(value));
    }
  }

  async expectCapacity(full: boolean) {
    const insert = this.page.getByRole('radio', { name: 'Insert vertex' });
    if (full) await expect(insert, 'At 20 vertices disable Insert vertex').toBeDisabled();
    else await expect(insert, 'Below 20 vertices allow Insert vertex').toBeEnabled();
    for (const name of ['Delete vertex', 'Add edge', 'Delete edge']) {
      await expect(this.page.getByRole('radio', { name }), `${name} is independent of capacity`).toBeEnabled();
    }
    for (const name of ['New graph', 'Clear']) {
      await expect(this.page.getByRole('button', { name }), `${name} remains available`).toBeEnabled();
    }
  }

  async tryInsertAtCapacity() {
    const run = this.page.getByRole('button', { name: 'Run insert vertex' });
    if (!await run.isVisible()) return; // The form may have switched to an enabled operation.
    await expect(run, 'The selected insertion cannot run when full').toBeDisabled();
    const input = this.page.getByRole('textbox', { name: 'Vertex', exact: true });
    if (await input.isEnabled()) {
      await input.fill('42');
      await input.press('Enter');
    }
  }

  async enterEndpoints() {
    await this.page.getByRole('radio', { name: 'Add edge', exact: true }).click();
    const a = this.page.getByRole('textbox', { name: 'Vertex A' });
    const b = this.page.getByRole('textbox', { name: 'Vertex B' });
    await a.fill('0');
    await b.fill('');
    await b.press('Enter');
    await expect(b, 'blank endpoint B is invalid').toHaveAttribute('aria-invalid', 'true');
    await b.fill('19');
    await b.selectText();
    await b.press('ControlOrMeta+x');
    await expect(b, 'cut clears Vertex B before paste').toHaveValue('');
    await b.press('ControlOrMeta+v');
    await expect(b, 'paste in Vertex B').toHaveValue('19');
    const keys = this.page.getByRole('group', { name: 'Number keys' });
    await keys.getByRole('button', { name: 'Delete last digit' }).click();
    await keys.getByRole('button', { name: '2', exact: true }).click();
    await expect(a, 'keypad leaves Vertex A untouched').toHaveValue('0');
    await expect(b, 'keypad edits the second endpoint').toHaveValue('12');
    await b.press('Enter');
  }

  async diameter() {
    return (await new StageGeometry(this.page).settled('graph zoom')).nodes[0].width;
  }

  async zoomIn() {
    const before = await this.diameter();
    await new StageGeometry(this.page).clickZoomIn('graph zoom');
    const after = await this.diameter();
    expect(after, 'zooming in enlarges the vertices').toBeGreaterThan(before);
    return after;
  }

  async fit() {
    await this.page.getByRole('button', { name: 'Fit to screen' }).click();
    const { nodes } = await new StageGeometry(this.page).settled('Fit after zooming in');
    expect(nodes, 'all 20 vertices remain visible').toHaveLength(20);
    expect(nodes.filter(n => !n.inside), 'no vertices outside the stage after Fit').toEqual([]);
    const zoom = await this.page.getByRole('toolbar', { name: 'Zoom' }).boundingBox();
    const stage = await this.page.locator('#visualiser-container').boundingBox();
    if (!zoom || !stage) throw new Error('Expected the zoom controls and graph on screen');
    expect(nodes.filter(n => stage.x + n.x + n.width / 2 > zoom.x), 'vertices clear the zoom column').toEqual([]);
    return nodes[0].width;
  }

  async checkShared(labels: number[], edges: string[]) {
    const link = await this.shell.copyLink();
    const tab = await this.page.context().newPage();
    try {
      await tab.goto(link);
      const saved = new GraphPage(tab);
      await saved.checkCircle('copied graph in a fresh tab', labels, edges);
      expect(await saved.shell.codeListing(), 'shared graph has no operation history').toEqual([]);
      await tab.reload();
      await saved.checkCircle('reload the copied graph', labels, edges);
    } finally {
      await tab.close();
    }
  }

  async createNew() {
    await this.shell.createNew();
    await expect(this.page.locator('#visualiser-canvas circle').first(), 'New finishes drawing').toHaveCSS('opacity', '1');
  }

  async clear() {
    await this.shell.clear();
  }

  async rewind() {
    await this.shell.transport.rewind();
  }

  async finish() {
    await this.shell.transport.skipToEnd();
  }

  async next(code?: keyof typeof codeLines) {
    const start = await this.shell.progress();
    await this.shell.transport.stepForward();
    await expect.poll(() => this.shell.progress(), { message: 'Step forward advances playback' }).toBeGreaterThan(start);
    await expect(
      this.shell.transport.toolbar.getByRole('button', { name: /^(Play|Replay)$/ }),
      'Playback stops at the next boundary',
    ).toBeVisible();
    if (code) await this.expectCode(code);
  }

  async expectCode(code: keyof typeof codeLines) {
    const expected = codeLines[code];
    await expect.poll(() => this.shell.highlightedCode(), { message: `Step highlights line ${expected} containing ${code}` })
      .toEqual({ line: expected, text: expect.stringContaining(code) });
  }

  async drawing() {
    return this.page.locator('#visualiser-canvas').evaluate(readGraph);
  }

  async checkFrame(message: string, labels: number[], edges: string[], litVertices: number[] = [], litEdges: string[] = []) {
    await expect.poll(() => this.drawing(), { message }).toMatchObject({ labels, edges, litVertices, litEdges });
  }

  async checkCircle(message: string, labels: number[], edges: string[]) {
    // #871 places ascending labels clockwise from the top, 102 units apart.
    const radius = labels.length > 1 ? 51 / Math.sin(Math.PI / labels.length) : 0;
    const centres = labels.map((label, i) => {
      const angle = 2 * Math.PI * i / labels.length - Math.PI / 2;
      // Normalise negative zero at the origin and on the vertical axis.
      return [label, Math.round(radius * Math.cos(angle)) + 0, Math.round(radius * Math.sin(angle)) + 0];
    });
    await expect.poll(() => this.drawing(), { message }).toEqual({ labels, centres, edges, litVertices: [], litEdges: [] });
  }
}
