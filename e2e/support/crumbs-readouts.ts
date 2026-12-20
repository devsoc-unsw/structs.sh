import { expect, type Locator, type Page } from '@playwright/test';
import { CrumbsLocators } from './crumbs-locators';
import { ROLE_OF } from './sorting-view';

const STEP_TEXT = /^\s*(No steps yet|Step \d+ of \d+)\s*$/;

/**
 * What quicksort's `Step` card shows: `pivot` is the Pivot row's value (`–` when none), and `comparison` is
 * `–`, or the comparison as `<left> <op> <right> <✓|✗> <swatch>` with the swatch named by its canvas theme
 * token (`pointer`, `danger`, `compare`; client/src/visualiser/canvasThemes.ts) and then the comparison's
 * accessible name in brackets, e.g. `4 ≤ 2 ✗ pointer (4 <= 2, false)`.
 */
export interface StepCardReading {
  pivot: string;
  comparison: string;
}

/**
 * The phone strip above the array (shown below 861px wide, hidden from assistive tech): the primary count, the
 * goal after the slash, any ⭐ or ✗ after it, the comparison chip written as the Step card writes it (without the
 * bracketed name, which the strip doesn't have), and the tries left.
 */
export interface PhoneStripReading {
  shown: boolean;
  count: string;
  goal: string;
  outcome: string;
  comparison: string;
  left: string;
}

/** The readouts a run's counters are read from: status readouts by name, and the counts beside named stages. */
export interface CounterSpec {
  statuses: readonly string[];
  stages?: readonly string[];
}

/** Where the playback is after a step, and every counter (and, when asked for, the Step card) there. */
export interface Position {
  /** The playback's step readout, e.g. `Step 3 of 40`. */
  step: string;
  /** Each status readout by its name, and each stage count as `<region> stage count`. */
  counters: Record<string, number>;
  card?: StepCardReading;
}

export const stageCountName = (region: string) => `${region} stage count`;

/**
 * The /crumbs readouts that change as a run plays: the status counters, the count beside each stage's name in a
 * two-stage crumb (shown for sight only), quicksort's `Step` card, the phone strip, and the playback's step
 * readout, read as the player steps with Next step and Previous step.
 */
export class CrumbsReadouts {
  private readonly ui: CrumbsLocators;

  constructor(readonly page: Page) {
    this.ui = new CrumbsLocators(page);
  }

  private get stepReadout(): Locator {
    return this.ui.playback.locator('xpath=..').getByText(STEP_TEXT);
  }

  private get stepCard(): Locator {
    return this.page.getByRole('heading', { name: 'Step', exact: true, level: 2 }).locator('xpath=..');
  }

  private get phoneStrip(): Locator {
    return this.page.locator('div[aria-hidden="true"]').filter({ hasText: /\d+ left\s*$/ });
  }

  /** The count drawn beside the stage's name in its region header (`Insertion sort 20`). */
  private stageCount(region: string): Locator {
    return this.page
      .getByRole('region', { name: region, exact: true })
      .getByRole('heading', { name: region, exact: true, level: 2 })
      .locator('xpath=following-sibling::span[1]');
  }

  /** The step readout's text, read even where a narrow screen hides it. */
  async stepText(): Promise<string> {
    return ((await this.stepReadout.textContent()) ?? '').trim();
  }

  /** The count beside the stage's name, after checking it is visible: a count hidden from sight doesn't count. */
  async stageCountNumber(region: string, context: string): Promise<number> {
    const count = this.stageCount(region);
    if (!(await count.isVisible())) throw new Error(`${context}: the count beside the "${region}" stage's name should be visible`);
    const text = ((await count.textContent()) ?? '').trim();
    if (!/^-?\d+$/.test(text)) throw new Error(`${context}: the count beside the "${region}" stage's name should be a whole number, got "${text}"`);
    return Number(text);
  }

  /** Every counter in `spec`, read once. */
  async counters(spec: CounterSpec, context: string): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const name of spec.statuses) out[name] = await this.ui.readNumber(this.ui.status(name), `"${name}" status readout`, context);
    for (const region of spec.stages ?? []) out[stageCountName(region)] = await this.stageCountNumber(region, context);
    return out;
  }

  async readStepCard(context: string): Promise<StepCardReading> {
    await expect(this.stepCard, `${context}: quicksort's sidebar should have a card headed "Step"`).toHaveCount(1);
    return this.stepCard.evaluate((card, roles) => {
      const text = (el: Element | null | undefined) => (el?.textContent ?? '').trim();
      const seen = (el: Element) => {
        const box = el.getBoundingClientRect();
        return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && box.width > 0 && box.height > 0;
      };
      const key = Array.from(card.querySelectorAll('span')).find((span) => text(span) === 'Pivot');
      const pivot = text(key?.nextElementSibling);
      // The card is its title, the Pivot row, then the comparison: an <output>, or `–` when there is none.
      const chip = card.lastElementChild;
      if (!chip || !seen(chip)) return { pivot, comparison: `(the comparison is not visible: "${text(chip)}")` };
      const output = chip.querySelector('output');
      if (!output) return { pivot, comparison: text(chip) === '–' ? '–' : `(neither a comparison nor –: "${text(chip)}")` };
      const [swatch, expr, mark] = Array.from(output.children);
      const colour = getComputedStyle(swatch).backgroundColor;
      const hidden = [[output, 'comparison'], [swatch, 'swatch'], [expr, 'expression'], [mark, '✓ or ✗']]
        .filter(([el]) => !el || !seen(el as Element))
        .map(([, what]) => ` (${what} not visible)`)
        .join('');
      return {
        pivot,
        comparison: `${text(expr)} ${text(mark)} ${roles[colour] ?? colour} (${output.getAttribute('aria-label') ?? ''})${hidden}`,
      };
    }, ROLE_OF);
  }

  async readPhoneStrip(context: string): Promise<PhoneStripReading> {
    await expect(this.phoneStrip, `${context}: /crumbs should have one phone strip ending "<n> left"`).toHaveCount(1);
    return this.phoneStrip.evaluate((strip, roles) => {
      const text = (el: Element | null | undefined) => (el?.textContent ?? '').trim();
      const [score, right] = Array.from(strip.children);
      const [count, goal, outcome] = Array.from(score?.children ?? []);
      const parts = Array.from(right?.children ?? []);
      const chip = parts.length > 1 ? parts[0] : null;
      let comparison = '–';
      if (chip) {
        const [swatch, expr, mark] = Array.from(chip.children);
        const colour = getComputedStyle(swatch).backgroundColor;
        comparison = `${text(expr)} ${text(mark)} ${roles[colour] ?? colour}`;
      }
      const box = strip.getBoundingClientRect();
      return {
        shown: getComputedStyle(strip).display !== 'none' && box.width > 0 && box.height > 0,
        count: text(count),
        goal: text(goal),
        outcome: text(outcome),
        comparison,
        left: text(parts.at(-1)),
      };
    }, ROLE_OF);
  }

  /**
   * Everything in `spec` (and the Step card when `card` is set) once playback is paused and stops changing. While it
   * waits, the polled value says why it isn't settled yet, so a failure prints the last reason (a readout that can't
   * be read, still playing, or still changing).
   */
  async settled(spec: CounterSpec, card: boolean, context: string): Promise<Position> {
    let previous = '';
    let position: Position = { step: '', counters: {} };
    await expect
      .poll(
        async () => {
          await this.ui.waitTwoFrames();
          const playing = await this.ui.isReady(this.ui.playbackButton('Pause'));
          try {
            position = { step: await this.stepText(), counters: await this.counters(spec, context), ...(card ? { card: await this.readStepCard(context) } : {}) };
          } catch (error) {
            previous = '';
            return `a readout could not be read: ${error instanceof Error ? error.message : String(error)}`;
          }
          const now = JSON.stringify(position);
          const reason = playing ? `still playing at ${now}` : now === previous ? 'settled' : `still changing, now ${now}`;
          previous = now;
          return reason;
        },
        { intervals: [50], message: `${context}: the playback should pause and the step readout and counters stop changing` },
      )
      .toBe('settled');
    return position;
  }

  /**
   * Presses Next step or Previous step once, checks the step readout moves exactly `moves` steps (one, unless a
   * pinned quirk says otherwise: `Step N of M` to `Step N±1 of M`), and returns the settled position.
   */
  async step(action: 'Next step' | 'Previous step', spec: CounterSpec, card: boolean, context: string, moves = 1): Promise<Position> {
    const before = await this.stepText();
    const match = /^Step (\d+) of (\d+)$/.exec(before);
    if (!match) throw new Error(`${context}: the step readout should read "Step N of M" before pressing ${action}, got "${before}"`);
    const next = `Step ${Number(match[1]) + (action === 'Next step' ? moves : -moves)} of ${match[2]}`;
    await this.ui.clickWhenReady(this.ui.playbackButton(action), `${context}: ${action} button in the Playback toolbar`, `pressing ${action}`);
    await expect
      .poll(() => this.stepText(), { intervals: [25], message: `${context}: one press of ${action} should move the step readout ${moves} step(s), from "${before}" to exactly "${next}"` })
      .toBe(next);
    const position = await this.settled(spec, card, context);
    expect(position.step, `${context}: after one press of ${action} from "${before}" the playback should settle on "${next}"`).toBe(next);
    return position;
  }

  /**
   * Presses `action` until the step readout reaches the last step (`Step M of M`, for Next step) or the first
   * (`Step 0 of M`, for Previous step), and returns the position after each press. Each press moves one step, except
   * the first, which moves `firstMoves`. Stops after `max` presses.
   */
  async walk(action: 'Next step' | 'Previous step', spec: CounterSpec, card: boolean, context: string, firstMoves = 1, max = 400): Promise<Position[]> {
    const atEnd = (text: string) => {
      const match = /Step (\d+) of (\d+)/.exec(text);
      if (!match) return false;
      return action === 'Next step' ? match[1] === match[2] : match[1] === '0';
    };
    const positions: Position[] = [];
    while (!atEnd(await this.stepText())) {
      if (positions.length >= max) throw new Error(`${context}: ${action} pressed ${max} times without reaching the ${action === 'Next step' ? 'last' : 'first'} step (at "${await this.stepText()}")`);
      positions.push(await this.step(action, spec, card, `${context}, ${action} ${positions.length + 1}`, positions.length === 0 ? firstMoves : 1));
    }
    return positions;
  }

  /**
   * From the end of a run: Back to the start, then Next step to the last step, Previous step back to step 0, Skip to
   * the end and Back to the start again, reading every counter in `spec` after each. `previousFromLast` is how many
   * steps the first Previous step from the last step moves: 1, except where a pinned quirk says otherwise.
   */
  async stepThrough(spec: CounterSpec, context: string, previousFromLast = 1): Promise<SteppedRun> {
    await this.ui.transport.rewind();
    const start = await this.settled(spec, false, `${context}, Back to the start`);
    const forward = await this.walk('Next step', spec, false, context);
    const backward = await this.walk('Previous step', spec, false, context, previousFromLast);
    await this.ui.transport.skipToEnd(context);
    await this.ui.transport.rewind();
    const restart = await this.settled(spec, false, `${context}, Back to the start after Skip to the end`);
    return { start, forward, backward, restart };
  }
}

/** The counters read by `stepThrough`. */
export interface SteppedRun {
  start: Position;
  forward: Position[];
  backward: Position[];
  restart: Position;
}

const show = (counters: Record<string, number>) => Object.entries(counters).map(([name, n]) => `${name} ${n}`).join(', ');

/**
 * What is wrong with a `SteppedRun`, one line each: Back to the start (both times) and Previous step back to step 0
 * should show `start` (0 for a live count); Next step should never lower a counter, should end at `end`, and should
 * raise every counter that ends above its start at some step; Previous step should never raise one. Empty when right.
 */
export const counterProblems = (run: SteppedRun, start: Record<string, number>, end: Record<string, number>): string[] => {
  const problems: string[] = [];
  const expectAt = (what: string, at: Position, want: Record<string, number>) => {
    const same = Object.keys(want).length === Object.keys(at.counters).length && Object.entries(want).every(([name, n]) => at.counters[name] === n);
    if (!same) problems.push(`${what} ("${at.step}") shows ${show(at.counters)}, not ${show(want)}`);
  };
  const risen = new Set<string>();
  const check = (action: 'Next step' | 'Previous step', from: Position, positions: Position[]) => {
    positions.reduce((before, now) => {
      for (const [name, n] of Object.entries(now.counters)) {
        const was = before.counters[name];
        if (action === 'Next step' ? n < was : n > was) problems.push(`${action} from "${before.step}" to "${now.step}" ${action === 'Next step' ? 'lowered' : 'raised'} "${name}" from ${was} to ${n}`);
        if (action === 'Next step' && n > was) risen.add(name);
      }
      return now;
    }, from);
  };
  expectAt('Back to the start', run.start, start);
  check('Next step', run.start, run.forward);
  const last = run.forward.at(-1) ?? run.start;
  expectAt('Next step to the last step', last, end);
  const never = Object.keys(end).filter((name) => end[name] > start[name] && !risen.has(name));
  if (never.length) problems.push(`${never.join(', ')} never rose at any Next step`);
  check('Previous step', last, run.backward);
  expectAt('Previous step back to the first step', run.backward.at(-1) ?? last, start);
  expectAt('Back to the start after Skip to the end', run.restart, start);
  return problems;
};
