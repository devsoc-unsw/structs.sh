import { expect, type Page } from '@playwright/test';

type Operation = 'insert' | 'delete' | 'addEdge' | 'deleteEdge';

/** #871's controls and URL format live here so the scenarios survive the UI port. */
export class GraphPage {
  constructor(private readonly page: Page) {}

  async open(labels: number[], edges: string[]) {
    const data = [labels.length, ...labels, ...edges.flatMap(edge => edge.split('-'))];
    await this.page.goto('/visualiser/graphs/' + data.map(n => String(n).padStart(2, '0')).join(''));
    await expect(this.page.getByRole('button', { name: 'Create New' }), 'Graph editor loaded').toBeVisible();
    await this.checkCircle('open saved graph', labels, edges);
  }

  async run(command: Operation, ...args: number[]) {
    const button = this.page.getByRole('button', { name: command, exact: true });
    const inputs = this.page.getByRole('listitem').filter({ has: button }).getByRole('textbox');
    if (!await inputs.first().isVisible()) await button.click();
    for (const [i, value] of args.entries()) await inputs.nth(i).fill(String(value));
    await inputs.last().press('Enter');
  }

  async createNew() {
    await this.page.getByRole('button', { name: 'Create New' }).click();
    await expect(this.page.locator('#visualiser-canvas circle').first(), 'New finishes drawing').toHaveCSS('opacity', '1');
  }

  async clear() {
    await this.page.getByRole('button', { name: 'Reset All' }).click();
  }

  async rewind() {
    await this.page.getByTestId('FastRewindIcon').click();
  }

  async finish() {
    await this.page.getByTestId('FastForwardIcon').click();
  }

  async next(code?: string) {
    const slider = this.page.getByRole('slider');
    const start = await slider.inputValue();
    await this.page.getByTestId('SkipNextIcon').click();
    await expect(slider, 'Step forward advances playback').not.toHaveValue(start);
    let previous = '';
    await expect.poll(async () => {
      const value = await slider.inputValue();
      const stopped = value === previous;
      previous = value;
      return stopped;
    }, { message: 'Step forward pauses at the next animation boundary' }).toBe(true);
    if (code) {
      // Old lines retain rounded corners. The function signature stays unlit.
      const activeLines = () => this.page.locator('#code-canvas rect').evaluateAll(rows =>
        rows.filter(row => getComputedStyle(row).fill !== getComputedStyle(rows[0]).fill)
          .map(row => row.nextElementSibling?.textContent),
      );
      await expect.poll(activeLines, { message: `Step highlights the C statement containing ${code}` })
        .toEqual([expect.stringContaining(code)]);
    }
  }

  async drawing() {
    return this.page.locator('#visualiser-canvas').evaluate(canvas => {
      // Rewind keeps faded SVG elements in the DOM. Only count the visible drawing.
      const visible = (el: Element) => Number(getComputedStyle(el).opacity) > 0;
      const nodes = Array.from(canvas.querySelectorAll('text')).filter(visible).map(text => {
        const circle = text.previousElementSibling as SVGCircleElement;
        return {
          label: Number(text.textContent), x: circle.cx.baseVal.value, y: circle.cy.baseVal.value,
          marked: getComputedStyle(circle).fill !== 'rgb(235, 232, 244)',
        };
      }).sort((a, b) => a.label - b.label);

      // A straight edge must meet two rims. A floating endpoint or arrow is a failure.
      const endpoint = (point: DOMPoint) => {
        const node = nodes.find(n => Math.abs(Math.hypot(n.x - point.x, n.y - point.y) - 26) < 0.5);
        return node?.label ?? -1;
      };
      const lines = Array.from(canvas.querySelectorAll<SVGGeometryElement>('path, line'))
        .filter(line => !line.closest('defs') && visible(line)).map(line => {
          const length = line.getTotalLength();
          const start = line.getPointAtLength(0);
          const end = line.getPointAtLength(length);
          const style = getComputedStyle(line);
          const straight = Math.abs(length - Math.hypot(end.x - start.x, end.y - start.y)) < 0.1;
          const plain = style.markerStart === 'none' && style.markerEnd === 'none';
          const [a, b] = [endpoint(start), endpoint(end)].sort((x, y) => x - y);
          return { a, b, key: straight && plain ? `${a}-${b}` : 'curved or directed', marked: style.stroke !== 'rgb(0, 0, 0)' };
        }).sort((a, b) => a.a - b.a || a.b - b.b);
      return {
        labels: nodes.map(n => n.label),
        centres: nodes.map(n => [n.label, Math.round(n.x) + 0, Math.round(n.y) + 0]),
        edges: lines.map(line => line.key),
        litVertices: nodes.filter(n => n.marked).map(n => n.label),
        litEdges: lines.filter(line => line.marked).map(line => line.key),
      };
    });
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
