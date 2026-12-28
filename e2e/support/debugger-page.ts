import { expect, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { Drawing, nodeValues, type DrawnCircles, type DrawnStep, type PointerLabel } from './drawing';

export type { DrawnStep, PointerLabel } from './drawing';

/** What the page has shown of the compiler's download so far. */
type CompilerDownload = { stage: 'unseen' | 'downloading' | 'finished'; lastStatus: string };

/**
 * Console errors that are not the app's fault and are ignored by
 * consoleErrors(). Each is a development-only React warning: React prints it
 * from its development build only. The suite runs against the production
 * build by default, where neither is ever printed (checked by stepping
 * linked_list.c and bst.c on it with no filter: no console errors at all), so
 * these only matter when E2E_BASE_URL points at the dev server. They are kept
 * so that a dev-server run still checks for real errors. Neither breaks what
 * the user sees.
 */
const DEV_ONLY_WARNINGS: RegExp[] = [
  // React 19 warns when a library (MUI here) reads element.ref.
  /^Accessing element\.ref was removed in React 19\./,
  // A component passes a non-DOM prop through to a DOM element.
  /^React does not recognize the `[^`]+` prop on a DOM element\./,
];

/**
 * Drives the visual debugger page the way a user would.
 *
 * This is the only file that knows about the page's markup. Tests describe
 * behaviour ("step until line 4", "the list shows 1, 2, 3"), so when the UI or
 * the debugger engine changes, this file is what gets updated, not the tests.
 */
export class DebuggerPage {
  /** Every line the editor highlighted, in order, since the session started. */
  readonly visitedLines: number[] = [];

  /** Step buttons clicked so far (forward and back), and the line highlighted after each. */
  private stepsTaken = 0;
  private readonly lineAfterStep: (number | null)[] = [];
  private readonly errors: { step: number; text: string }[] = [];

  private readonly drawing: Drawing;

  constructor(readonly page: Page) {
    this.drawing = new Drawing(this.visualiser);
    // Listening from the start catches errors on load and between steps too.
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = message.text();
      if (DEV_ONLY_WARNINGS.some((warning) => warning.test(text))) return;
      this.errors.push({ step: this.stepsTaken, text: `console.error: ${text}` });
    });
    page.on('pageerror', (error) => {
      this.errors.push({ step: this.stepsTaken, text: `uncaught ${error.name}: ${error.message}` });
    });
  }

  // ---------------------------------------------------------------- locators

  get compileButton(): Locator {
    return this.page.getByRole('button', { name: 'Compile', exact: true });
  }

  get stepForwardButton(): Locator {
    return this.page.getByRole('button').filter({ has: this.page.getByTestId('RedoIcon') });
  }

  get stepBackButton(): Locator {
    return this.page.getByRole('button').filter({ has: this.page.getByTestId('UndoIcon') });
  }

  private get timelineSlider(): Locator {
    return this.page.locator('.MuiSlider-root input[type="range"]');
  }

  get console(): Locator {
    return this.page.locator('.Onboarding-codeEditor [role="button"][tabindex="0"]');
  }

  get configurePanel(): Locator {
    return this.page.locator('.Onboarding-configureMenu');
  }

  get visualiser(): Locator {
    return this.page.locator('.Onboarding-visualiserBox');
  }

  // ----------------------------------------------------------------- actions

  /** Opens the debugger with e2e/programs/<name> as the only file, selected. */
  async openProgram(name: string): Promise<void> {
    await this.openPrograms(name);
  }

  /**
   * Opens the debugger with each e2e/programs/<name> as a file in one folder,
   * and selects the first. selectProgram() switches between them without
   * reloading the page.
   */
  async openPrograms(...names: string[]): Promise<void> {
    const files = Object.fromEntries(
      names.map((name) => [
        name,
        {
          name,
          path: `root/e2e/${name}`,
          type: 'file',
          parentPath: 'root/e2e',
          data: readFileSync(new URL(`../programs/${name}`, import.meta.url), 'utf8'),
        },
      ]),
    );
    const fileSystem = {
      name: 'root',
      path: 'root',
      type: 'dir',
      children: {
        e2e: {
          name: 'e2e',
          path: 'root/e2e',
          type: 'dir',
          parentPath: 'root',
          children: files,
        },
      },
    };

    await this.page.addInitScript((fs) => {
      localStorage.setItem('Onboarding', 'done'); // skip the guided tour
      localStorage.setItem('fileSystem', JSON.stringify(fs));
    }, fileSystem);
    await this.watchCompilerDownload();

    await this.page.goto('/debugger');
    await this.page.getByText('root', { exact: true }).click();
    await this.page.getByText('e2e', { exact: true }).click();
    await this.selectProgram(names[0]);
  }

  /** Selects another file opened by openPrograms(), as the one Compile builds. */
  async selectProgram(name: string): Promise<void> {
    await this.page.getByText(name, { exact: true }).click();
  }

  /**
   * Opens one of the examples the debugger comes with, as a new visitor
   * sees them: `folder/name` under root.
   */
  async openExample(folder: string, name: string): Promise<void> {
    await this.page.addInitScript(() => {
      localStorage.setItem('Onboarding', 'done'); // skip the guided tour
    });
    await this.watchCompilerDownload();
    await this.page.goto('/debugger');
    await this.page.getByText('root', { exact: true }).click();
    await this.page.getByText(folder, { exact: true }).click();
    await this.page.getByText(name, { exact: true }).click();
  }

  /**
   * Waits until the compiler has finished downloading: the "Loading compiler
   * N%" status appeared and has gone again. Call it after openProgram().
   *
   * The status can come and go before this is called, or not be shown yet, so
   * this reads what a watcher installed before the page loaded saw, rather
   * than the status as it is now.
   */
  async waitForCompilerDownload(timeoutMs = 60_000): Promise<void> {
    try {
      await this.page.waitForFunction(
        () =>
          (window as unknown as { __e2eCompilerDownload?: CompilerDownload }).__e2eCompilerDownload?.stage ===
          'finished',
        null,
        { timeout: timeoutMs },
      );
    } catch {
      const seen = await this.page.evaluate(
        () => (window as unknown as { __e2eCompilerDownload?: CompilerDownload }).__e2eCompilerDownload,
      );
      throw new Error(
        `the compiler did not finish downloading within ${timeoutMs}ms: ` +
          (seen?.lastStatus
            ? `the status still read "${seen.lastStatus}"`
            : 'the "Loading compiler" status never appeared'),
      );
    }
  }

  /**
   * Takes the browser offline for the rest of the test: every request the
   * page or its workers make from now on fails, as with the network off.
   */
  async goOffline(): Promise<void> {
    await this.page.context().setOffline(true);
  }

  /**
   * Starts listing every request the browser makes from now on, from the page
   * and its Web Workers alike, as "METHOD url". The returned list keeps
   * growing as requests are made, so read it at the end of the test.
   */
  recordRequests(): string[] {
    const requests: string[] = [];
    this.page.context().on('request', (request) => {
      requests.push(`${request.method()} ${request.url()}`);
    });
    return requests;
  }

  /** Types a line into the console as the program's input, and presses Enter. */
  async typeLine(text: string): Promise<void> {
    await this.console.click();
    await this.page.keyboard.type(text);
    await this.page.keyboard.press('Enter');
  }

  /** Presses Ctrl+D in the console, ending the program's input. */
  async sendEndOfFile(): Promise<void> {
    await this.console.click();
    await this.page.keyboard.press('Control+d');
  }

  /** Compiles the open program and waits until stepping is possible. */
  async startSession(): Promise<void> {
    await this.compileButton.click();
    try {
      await expect(this.stepForwardButton).toBeEnabled();
    } catch {
      throw new Error(
        `debug session did not start: after clicking Compile the step button stayed disabled; ` +
          `the console shows: ${await this.consoleForError()}`,
      );
    }
  }

  /** Clicks step forward once. Returns false once the client reports the session ended. */
  async stepForward(): Promise<boolean> {
    this.stepsTaken++;
    try {
      await this.stepForwardButton.click({ timeout: 10_000 });
    } catch {
      throw new Error(
        `could not step forward: the step button stayed disabled for 10000ms; ` +
          `lines visited: [${this.visitedLines.join(', ')}]; the console shows: ${await this.consoleForError()}`,
      );
    }
    const active = await this.waitUntilIdle();
    const line = await this.currentLine();
    this.lineAfterStep[this.stepsTaken] = line;
    this.recordLine(line);
    return active;
  }

  async stepBack(): Promise<void> {
    this.stepsTaken++;
    await this.stepBackButton.click();
    await this.waitUntilIdle();
    this.lineAfterStep[this.stepsTaken] = await this.currentLine();
  }

  /** Steps forward until the editor highlights `line`. */
  async stepUntilLine(line: number, maxClicks = 60): Promise<void> {
    for (let i = 0; i < maxClicks; i++) {
      if ((await this.currentLine()) === line) return;
      if (!(await this.stepForward())) break;
    }
    if ((await this.currentLine()) === line) return;
    throw new Error(
      `never reached line ${line}; lines visited: [${this.visitedLines.join(', ')}]; ` +
        `the console shows: ${await this.consoleForError()}`,
    );
  }

  /** Steps forward until the session ends. Returns the lines visited. */
  async runToEnd(maxClicks = 60): Promise<number[]> {
    // If the highlighted line stops changing but stepping stays enabled, the
    // program has most likely finished without the session noticing.
    const stallLimit = 4;
    let stalled = 0;
    for (let i = 0; i < maxClicks; i++) {
      const before = await this.currentLine();
      if (!(await this.stepForward())) return this.visitedLines;
      stalled = (await this.currentLine()) === before ? stalled + 1 : 0;
      if (stalled >= stallLimit) {
        throw new Error(
          `stepping stopped making progress but the session did not end; ` +
            `lines visited: [${this.visitedLines.join(', ')}]; the console shows: ${await this.consoleForError()}`,
        );
      }
    }
    throw new Error(
      `session still running after ${maxClicks} steps; the console shows: ${await this.consoleForError()}`,
    );
  }

  /**
   * Steps forward up to `maxSteps` times, for a program that may wait for
   * input or loop forever. Stops early when the session ends, or once
   * `stallLimit` steps in a row stay on the same line. Returns the lines
   * visited.
   */
  async stepAWhile(maxSteps = 25, stallLimit = 3): Promise<number[]> {
    let stalled = 0;
    for (let i = 0; i < maxSteps && stalled < stallLimit; i++) {
      const before = await this.currentLine();
      if (!(await this.stepForward())) break;
      stalled = (await this.currentLine()) === before ? stalled + 1 : 0;
    }
    return this.visitedLines;
  }

  /**
   * Steps forward until a step doesn't move along the timeline while the session
   * goes on: the program waits for a line to be typed. Fails if the session
   * ends or after `maxClicks`.
   */
  async stepUntilWaitingForInput(maxClicks = 60): Promise<void> {
    for (let i = 0; i < maxClicks; i++) {
      const before = await this.timelinePosition();
      if (!(await this.stepForward())) {
        throw new Error(
          `the session ended before the program waited for input; ` +
            `lines visited: [${this.visitedLines.join(', ')}]; the console shows: ${await this.consoleForError()}`,
        );
      }
      if ((await this.timelinePosition()) === before) return;
    }
    throw new Error(
      `the program did not wait for input within ${maxClicks} steps; ` +
        `lines visited: [${this.visitedLines.join(', ')}]; the console shows: ${await this.consoleForError()}`,
    );
  }

  // ----------------------------------------------------------------- reading

  /** The lines the console shows, with their spaces, without the line being typed. */
  async consoleLines(): Promise<string[]> {
    return this.console.evaluate((el) =>
      Array.from(el.firstElementChild?.children ?? [], (line) => line.textContent ?? ''),
    );
  }

  /** The line the editor currently highlights, or null if none. */
  async currentLine(): Promise<number | null> {
    return this.page.evaluate(() => {
      type Marker = { clazz: string; range: { start: { row: number } } };
      const el = document.querySelector('.ace_editor') as
        | (Element & { env?: { editor: { session: { getMarkers(front: boolean): Record<string, Marker> } } } })
        | null;
      const markers = Object.values(el?.env?.editor.session.getMarkers(false) ?? {});
      const marker = markers.find((m) => m.clazz === 'current-line-marker');
      // Before the first step the marker sits on "line 0".
      return marker && marker.range.start.row >= 0 ? marker.range.start.row + 1 : null;
    });
  }

  /** Labels drawn in the visualiser: node values and pointer names. */
  async visualisedLabels(): Promise<string[]> {
    return this.drawing.labels();
  }

  /** The labels a user can see once the drawing has stopped changing (see Drawing). */
  async settledVisibleLabels(stableMs = 500, timeoutMs = 10_000): Promise<string[]> {
    return this.drawing.settledVisibleLabels(stableMs, timeoutMs);
  }

  /**
   * Steps forward until the session ends, reading the visible, settled drawing
   * after every step. Returns each step's highlighted line and labels, in order.
   */
  async drawingAtEachStep(maxSteps = 60): Promise<DrawnStep[]> {
    const steps: DrawnStep[] = [];
    for (let i = 0; i < maxSteps; i++) {
      const active = await this.stepForward();
      const labels = await this.settledVisibleLabels();
      steps.push({ line: await this.currentLine(), labels, nodes: DebuggerPage.nodeValues(labels) });
      if (!active) return steps;
    }
    throw new Error(
      `session still running after ${maxSteps} steps; lines visited: [${this.visitedLines.join(', ')}]`,
    );
  }

  /**
   * The labels that are node values: a number, or "??" for a node whose value
   * could not be read. The others are pointer names ("list", "head, n").
   */
  static nodeValues(labels: string[]): string[] {
    return nodeValues(labels);
  }

  /** The pointer names drawn once the drawing has stopped moving, each with the node it points at (see Drawing). */
  async settledPointerLabels(stableMs = 500, timeoutMs = 10_000): Promise<PointerLabel[]> {
    return this.drawing.settledPointerLabels(stableMs, timeoutMs);
  }

  /** The nodes drawn once the drawing has stopped moving, which lie on each other and which are cut off (see Drawing). */
  async settledCircles(stableMs = 500, timeoutMs = 10_000): Promise<DrawnCircles> {
    return this.drawing.settledCircles(stableMs, timeoutMs);
  }

  /** How many arrows go back over a list once the drawing has stopped changing (see Drawing). */
  async settledArrowsBack(stableMs = 500, timeoutMs = 10_000): Promise<number> {
    return this.drawing.settledArrowsBack(stableMs, timeoutMs);
  }

  /**
   * Errors the page logged with console.error, and exceptions it didn't
   * catch, since it was opened, each with the step it came after, as
   * "after step 3 (line 9): console.error: ... (x2)". The same error repeated
   * after one step is listed once with its count. Development-only React
   * warnings are left out (see DEV_ONLY_WARNINGS).
   */
  consoleErrors(): string[] {
    const counted = new Map<string, number>();
    for (const { step, text } of this.errors) {
      const when =
        step === 0
          ? 'before the first step'
          : `after step ${step} (line ${this.lineAfterStep[step] ?? 'not read yet'})`;
      const key = `${when}: ${text}`;
      counted.set(key, (counted.get(key) ?? 0) + 1);
    }
    return [...counted].map(([key, count]) => (count > 1 ? `${key} (x${count})` : key));
  }

  // ----------------------------------------------------------------- helpers

  /**
   * Before the page loads, starts watching for the "Loading compiler" status,
   * so waitForCompilerDownload() knows it came and went even if that happened
   * before it was called.
   */
  private async watchCompilerDownload(): Promise<void> {
    await this.page.addInitScript(() => {
      const download: CompilerDownload = { stage: 'unseen', lastStatus: '' };
      (window as unknown as { __e2eCompilerDownload: CompilerDownload }).__e2eCompilerDownload = download;
      const check = () => {
        const status = Array.from(document.querySelectorAll('[role="status"]')).find((el) =>
          el.textContent?.startsWith('Loading compiler'),
        );
        if (status) {
          if (download.stage === 'unseen') download.stage = 'downloading';
          download.lastStatus = status.textContent ?? '';
        } else if (download.stage === 'downloading') {
          download.stage = 'finished';
        }
      };
      new MutationObserver(check).observe(document, { childList: true, subtree: true, characterData: true });
    });
  }

  /**
   * The console's text as one quoted line, for error messages, so a failure
   * says what the program printed or why it could not run.
   */
  private async consoleForError(): Promise<string> {
    const text = await this.console.innerText({ timeout: 2_000 }).catch(() => null);
    return text === null ? '(the console could not be read)' : JSON.stringify(text.trim());
  }

  /** The step shown and the last step on the timeline, such as "3 of 5". */
  private async timelinePosition(): Promise<string> {
    const slider = this.timelineSlider;
    return `${await slider.getAttribute('aria-valuenow')} of ${await slider.getAttribute('max')}`;
  }

  private recordLine(line: number | null) {
    if (line !== null && this.visitedLines.at(-1) !== line) this.visitedLines.push(line);
  }

  /**
   * A step is finished when the step button is usable again. The session has
   * ended only if the client showed its "Debug session ended." toast; a button
   * that stays disabled without it is a stall and fails. Returns whether the
   * session is still active.
   *
   * The click handler disables the button before it asks the server for the
   * next step, and React applies that before click() returns, so there is no
   * gap where the old enabled state could be read as "finished".
   */
  private async waitUntilIdle(timeoutMs = 10_000): Promise<boolean> {
    const sessionEnded = this.page.getByText('Debug session ended.', { exact: true });
    const stepReady = this.stepForwardButton.and(this.page.locator(':enabled'));
    try {
      await expect(sessionEnded.or(stepReady).first()).toBeVisible({ timeout: timeoutMs });
    } catch {
      throw new Error(
        `step did not finish within ${timeoutMs}ms: the step button stayed disabled and no ` +
          `"Debug session ended." toast appeared; lines visited: [${this.visitedLines.join(', ')}]; ` +
          `the console shows: ${await this.consoleForError()}`,
      );
    }
    return !(await sessionEnded.isVisible());
  }
}
