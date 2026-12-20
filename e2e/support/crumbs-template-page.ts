import { expect, type Locator, type Page } from '@playwright/test';
import type { CrumbsPage } from './crumbs-page';
import { CrumbsLocators } from './crumbs-locators';
import { CrumbsOperationBuilder } from './crumbs-operations';
import { CrumbsStages, type Counter } from './crumbs-stages';
import { bstFromPreorder, describeTree, treeFromNodes } from './tree-drawing';
import { readDrawnTexts } from './visualiser-drawing';

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;

/**
 * How a try is scored: solved with exactly this Score, or unsolved with exactly this Try result text, which names
 * each count beside its algorithm (`missReason` in client/src/crumbs/templates.ts).
 */
export type Scored = { score: number } | { unsolved: string };
const wholeNumber = (n: number) => new RegExp(`(?<![\\d.])${n}(?![\\d.])`);

/**
 * Checkpoint 2 additions to the /crumbs page object: the template-specific readouts, try outcomes
 * (solved or unsolved), the two-stage layout and drawings, the target tree and the Index drift operation builder.
 * Checkpoint 1 behaviour (slots, Run, Skip, Playback, Goal, Score, Tries left) stays in `CrumbsPage`.
 * See "The crumbs game" in e2e/README.md for the contract these locators rely on.
 */
export class CrumbsTemplatePage {
  private readonly ui: CrumbsLocators;
  readonly operations: CrumbsOperationBuilder;
  readonly stages: CrumbsStages;

  constructor(readonly page: Page) {
    this.ui = new CrumbsLocators(page);
    this.operations = new CrumbsOperationBuilder(page);
    this.stages = new CrumbsStages(this.ui);
  }

  private get tryChips(): Locator {
    return this.page.getByRole('list', { name: 'Tries', exact: true }).getByRole('listitem');
  }

  /** The first number in the named status readout, after checking it is visible. */
  async statusNumber(name: string, context: string): Promise<number> {
    return this.ui.readNumber(this.ui.status(name), `"${name}" status readout`, context);
  }

  /**
   * Right after Run, samples each counter while playback plays by itself until every counter has been read
   * strictly between 0 and its final count while Animation progress was still below 100.
   * A counter that jumps straight to its final count on Run, or only updates at the end, never passes.
   */
  async expectCountersAnimate(counters: readonly Counter[], context: string): Promise<void> {
    const seen = new Set<string>();
    const last = new Map<string, string>();
    await expect
      .poll(
        async () => {
          for (const { name, final } of counters) {
            const value = await this.statusNumber(name, context);
            const progress = await this.ui.progress(context);
            if (value > 0 && value < final && progress < 100) seen.add(name);
            last.set(name, `${value} at progress ${Math.round(progress)}`);
          }
          return counters
            .filter(({ name }) => !seen.has(name))
            .map(({ name, final }) => `"${name}" never read between 0 and ${final} mid-run (last ${last.get(name)})`);
        },
        {
          intervals: [50],
          timeout: 30_000,
          message: `${context}: after Run, each counter should animate by itself through a value strictly between 0 and its final count while Animation progress is below 100`,
        },
      )
      .toEqual([]);
  }

  /** Crumb rules must include each pattern, and must not still describe the quicksort crumb. */
  async expectRules(patterns: readonly RegExp[], context: string): Promise<void> {
    const rules = this.ui.rulesRegion;
    await expect(rules, `${context}: /crumbs should show a Crumb rules region`).toBeVisible();
    for (const pattern of patterns) {
      await expect(rules, `${context}: Crumb rules should contain text matching ${pattern}`).toContainText(pattern);
    }
    await expect(
      rules,
      `${context}: Crumb rules must describe this template, not quicksort (no text matching /quicksort|pivot/i)`,
    ).not.toContainText(/quicksort|pivot/i);
  }

  /** `Score` shows no number: it is hidden, or its text has no digits (for example `–` or `✗`). */
  async expectNoScore(context: string): Promise<void> {
    const score = this.ui.status('Score');
    await expect
      .poll(async () => ((await score.isVisible()) ? ((await score.textContent()) ?? '').trim() : '(hidden)'), {
        message: `${context}: Score must not show a number when the try it reports is unsolved (no solved try to rank)`,
      })
      .not.toMatch(/\d/);
  }

  /** `Goal reached` is visible (`expected` true) or absent/hidden (`expected` false). */
  async expectGoalReached(expected: boolean, context: string): Promise<void> {
    const badge = this.ui.status('Goal reached');
    if (expected) {
      await expect(badge, `${context}: "Goal reached" status should be visible`).toBeVisible();
    } else {
      await expect(badge, `${context}: "Goal reached" status must not be visible`).toBeHidden();
    }
  }

  /**
   * The spent try chips in the `Tries` list, in order: `✗` for an unsolved try, `<score>` or `<score> ⭐`
   * for a solved one. Unspent chips are left out, so pass the chips expected so far.
   */
  async expectTryChips(expected: readonly string[], context: string): Promise<void> {
    await expect(this.tryChips, `${context}: the Tries list should always show 3 chips`).toHaveCount(3);
    await expect
      .poll(
        async () => {
          const texts = await this.tryChips.allTextContents();
          return texts.slice(0, expected.length).map((text) => text.replace(/\s+/g, ' ').trim());
        },
        { message: `${context}: the first ${expected.length} chip(s) in the Tries list should read ${JSON.stringify(expected)}` },
      )
      .toEqual([...expected]);
  }

  /**
   * The `Try result` readout explains an unsolved try. `numbers` must each appear as a whole number,
   * and `words` must each match, in any order.
   */
  async expectTryResult(numbers: readonly number[], words: readonly RegExp[], context: string): Promise<void> {
    const result = this.ui.status('Try result');
    await expect(result, `${context}: a "Try result" status should explain why the try is unsolved`).toBeVisible();
    for (const n of numbers) {
      await expect(result, `${context}: "Try result" should mention ${n} as a whole number`).toHaveText(wholeNumber(n));
    }
    for (const word of words) {
      await expect(result, `${context}: "Try result" should contain text matching ${word}`).toContainText(word);
    }
  }

  /**
   * The try is scored as `scored` says: Score's text is exactly `score`, or there is no Score and the Try result's
   * text is exactly `unsolved`, so each count must sit beside the algorithm it belongs to.
   */
  async expectScored(scored: Scored, context: string): Promise<void> {
    if ('score' in scored) {
      const score = this.ui.status('Score');
      await expect(score, `${context}: a solved try should show its Score`).toBeVisible();
      await expect(score, `${context}: Score's text should be exactly "${scored.score}"`).toHaveText(String(scored.score));
      return;
    }
    const result = this.ui.status('Try result');
    await expect(result, `${context}: a "Try result" status should explain why the try is unsolved`).toBeVisible();
    await expect(result, `${context}: "Try result" should read exactly "${scored.unsolved}"`).toHaveText(scored.unsolved);
    await this.expectNoScore(context);
  }

  /** Exactly one `Playback` toolbar on the page, shared by every stage. */
  async expectOnePlaybackToolbar(context: string): Promise<void> {
    await expect(
      this.page.getByRole('toolbar', { name: 'Playback', exact: true }),
      `${context}: both stages must share one Playback toolbar, so exactly one should exist`,
    ).toHaveCount(1);
  }

  /** Both stage regions are visible, each drawing an <svg>, with `first` fully left of `second` and overlapping it vertically. */
  async expectStagesSideBySide(first: string, second: string, context: string): Promise<void> {
    const [a, b] = await this.stageBoxes(first, second, context);
    const sideBySide = a.x + a.width <= b.x + 1 && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(
      sideBySide,
      `${context}: on desktop the "${first}" stage (x ${Math.round(a.x)}-${Math.round(a.x + a.width)}, y ${Math.round(a.y)}-${Math.round(a.y + a.height)}) should sit left of the "${second}" stage (x ${Math.round(b.x)}-${Math.round(b.x + b.width)}, y ${Math.round(b.y)}-${Math.round(b.y + b.height)}) on the same row`,
    ).toBe(true);
  }

  /** Both stage regions are visible, `first` fully above `second`, and both fit the viewport's width. */
  async expectStagesStacked(first: string, second: string, context: string): Promise<void> {
    const [a, b] = await this.stageBoxes(first, second, context);
    const width = this.page.viewportSize()?.width ?? 0;
    expect(
      a.y + a.height <= b.y + 1,
      `${context}: on a phone the "${first}" stage (bottom ${Math.round(a.y + a.height)}) should be stacked above the "${second}" stage (top ${Math.round(b.y)})`,
    ).toBe(true);
    for (const [name, box] of [[first, a], [second, b]] as const) {
      expect(
        box.x >= -1 && box.x + box.width <= width + 1,
        `${context}: the "${name}" stage (x ${Math.round(box.x)}-${Math.round(box.x + box.width)}) should fit the ${width}px viewport width`,
      ).toBe(true);
    }
  }

  /** The `Target tree` figure is visible, draws the target BST in its <svg>, and lists its preorder as `6, 3, 1, ...`. */
  async expectTargetTree(preorder: readonly number[], context: string): Promise<void> {
    const figure = this.page.getByRole('figure', { name: 'Target tree', exact: true });
    await expect(figure, `${context}: /crumbs should show a figure named "Target tree"`).toBeVisible();
    await expect(figure.locator('svg').first(), `${context}: the Target tree figure should draw the tree in an <svg>`).toBeVisible();
    await expect(
      figure,
      `${context}: the Target tree figure should include its preorder "${preorder.join(', ')}" as text (a caption or visually hidden text)`,
    ).toContainText(preorder.join(', '));
    const expectedTree = describeTree(bstFromPreorder(preorder));
    await expect
      .poll(
        async () => describeTree(treeFromNodes((await readDrawnTexts(figure.locator('svg text'))).sort((a, b) => a.x - b.x))),
        { message: `${context}: the Target tree <svg> should draw the target BST ${expectedTree} (rebuilt from visible <text> node positions)` },
      )
      .toBe(expectedTree);
  }

  /** Swaps free slots until Crumb array reads `target`, then checks it does. */
  async arrange(crumbsPage: CrumbsPage, target: readonly number[], context: string): Promise<void> {
    const values = await crumbsPage.values();
    for (let i = 0; i < target.length; i += 1) {
      if (values[i] === target[i]) continue;
      const from = values.indexOf(target[i], i + 1);
      if (from < 0) throw new Error(`${context}: cannot arrange ${fmt(values)} into ${fmt(target)}: ${target[i]} is not after slot ${i}`);
      await crumbsPage.swap(i, from);
      [values[i], values[from]] = [values[from], values[i]];
    }
    expect(await crumbsPage.values(), `${context}: swapping free slots should arrange Crumb array as ${fmt(target)}`).toEqual([...target]);
  }

  private async stageBoxes(first: string, second: string, context: string) {
    const boxes = [];
    for (const name of [first, second]) {
      const region = this.stages.region(name);
      await expect(region, `${context}: a region named "${name}" should show that algorithm's stage`).toBeVisible();
      await expect(region.locator('svg').first(), `${context}: the "${name}" stage should draw into an <svg>`).toBeVisible();
      const box = await region.boundingBox();
      if (!box) throw new Error(`${context}: the "${name}" stage has no bounding box`);
      boxes.push(box);
    }
    return boxes;
  }
}
