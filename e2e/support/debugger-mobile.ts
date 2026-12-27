import { expect, type Locator } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { DebuggerPage } from './debugger-page';
import { boxOf, expectNoHorizontalOverflow, showBox } from './page-fit';

const panes = ['Files', 'Code', 'Variables', 'Diagram'] as const;
type Pane = (typeof panes)[number];

export class MobileDebugger {
  constructor(private readonly debuggerPage: DebuggerPage) {}

  private get page() {
    return this.debuggerPage.page;
  }

  private get panels(): Record<Pane, Locator> {
    return {
      Files: this.page.locator('.Onboarding-sidebar'),
      Code: this.page.locator('.ace_editor'),
      Variables: this.page.locator('.Onboarding-inspectionMenu'),
      Diagram: this.debuggerPage.visualiser,
    };
  }

  get inspectTab() {
    return this.page.getByRole('tab', { name: 'Inspect', exact: true });
  }

  get playButton() {
    return this.page.locator('.Onboarding-playButton');
  }

  get timeline() {
    return this.page.getByRole('slider', { name: 'Debugger timeline', exact: true });
  }

  private get timelineRoot() {
    return this.page.locator('.MuiSlider-root').filter({ has: this.timeline });
  }

  async tapTimelineAt(fraction: number) {
    const { left, top, right, bottom } = await boxOf(this.timelineRoot, 'debugger timeline');
    await this.page.touchscreen.tap(left + (right - left) * fraction, (top + bottom) / 2);
  }

  /**
   * Moves the timeline to `step` with the keyboard, then taps the middle of the area where its open
   * value label covers `control`. Returns a description of the tap and the step a slider jump there gives.
   */
  async tapUnderTimelineLabel(control: Locator, name: string, step: number) {
    const context = `timeline at step ${step}, value label over ${name}`;
    await this.timeline.press('Home');
    // The label opens only on keyboard focus, so refocus in case the timeline was last focused by a tap.
    await this.timeline.blur();
    for (let i = 0; i < step; i++) await this.timeline.press('ArrowRight');
    await expect(this.timeline, `${context}: Home then ArrowRight x${step} should reach the step`).toHaveValue(String(step));
    const label = this.timelineRoot.locator('.MuiSlider-valueLabel');
    await expect(label, `${context}: the focused timeline should show its value label`).toHaveClass(/MuiSlider-valueLabelOpen/);
    await expect.poll(
      () => this.timelineRoot.evaluate(root => root.getAnimations({ subtree: true }).length),
      { message: `${context}: the thumb and label should stop moving` },
    ).toBe(0);

    const labelBox = await boxOf(label, context);
    const controlBox = await boxOf(control, context);
    const left = Math.max(labelBox.left, controlBox.left);
    const right = Math.min(labelBox.right, controlBox.right);
    const top = Math.max(labelBox.top, controlBox.top);
    const bottom = Math.min(labelBox.bottom, controlBox.bottom);
    expect(
      Math.min(right - left, bottom - top),
      `${context}: this test needs an overlap of at least 10px each way to tap; ` +
        `label ${showBox(labelBox)}, ${name} ${showBox(controlBox)}`,
    ).toBeGreaterThanOrEqual(10);

    const x = (left + right) / 2;
    const y = (top + bottom) / 2;
    const track = await boxOf(this.timelineRoot, context);
    const max = Number(await this.timeline.getAttribute('max'));
    const jump = Math.round(((x - track.left) / (track.right - track.left)) * max);
    await this.page.touchscreen.tap(x, y);
    return { tap: `${context}, tapped at (${Math.round(x)}, ${Math.round(y)})`, jump };
  }

  private button(name: Pane) {
    return this.page.getByRole('button', { name, exact: true });
  }

  async openWorkspace() {
    await this.page.addInitScript(() => localStorage.setItem('Onboarding', 'done'));
    await this.page.goto('/debugger');
  }

  async seedInvalidTourProgram() {
    const name = 'compile_error.c';
    const data = readFileSync(new URL(`../programs/${name}`, import.meta.url), 'utf8');
    await this.page.addInitScript(({ name, data }) => {
      const file = { name, data, type: 'file', path: `root/e2e/${name}`, parentPath: 'root/e2e' };
      const e2e = { name: 'e2e', type: 'dir', path: 'root/e2e', parentPath: 'root', children: { [name]: file } };
      localStorage.setItem('fileSystem', JSON.stringify({ name: 'root', type: 'dir', path: 'root', children: { e2e } }));
    }, { name, data });
  }

  async openTourProgram(folder: string, file: string) {
    await this.page.goto('/debugger');
    await this.advanceTour(1, 2, 3, 4, 5, 6, 7);
    await this.openTourFolder('root');
    await this.advanceTour(9);
    await this.openTourFolder(folder);
    await this.debuggerPage.selectProgram(file);
    await this.expectTourStep(11);
  }

  get tourHeading() {
    return this.page.getByRole('alertdialog').getByRole('heading');
  }

  get rootFolder() {
    return this.panels.Files.getByRole('button', { name: 'root', exact: true });
  }

  get startTourButton() {
    return this.page.getByRole('button', { name: 'Start Onboardings' });
  }

  get editingHello() {
    return this.page.getByText('Editing hello.c', { exact: true });
  }

  async startTourDuringCompile() {
    // Keep both clicks in the same task so the compiler cannot reply between them.
    await this.page.evaluate(() => {
      document.querySelector<HTMLButtonElement>('.Onboarding-compileButton')!.click();
      document.querySelector<HTMLButtonElement>('button.onboardingButton')!.click();
    });
    await this.expectTourStep(1);
  }

  /** Fails unless every control receives a tap at its centre while the notification is on screen. */
  private async expectTappableDuringSessionNotification(controls: Record<string, Locator>) {
    const notice = this.page.getByText('Debug session started.', { exact: true });
    await expect(notice, 'compiling should announce the new session').toBeVisible();
    // Sample everything in one task. A tap alone can retry until the notification disappears.
    const handles = await Promise.all(Object.values(controls).map(control => control.elementHandle()));
    const { noticeVisible, receivesTap } = await notice.evaluate((notification, buttons) => ({
      noticeVisible: notification.checkVisibility({ visibilityProperty: true }),
      receivesTap: buttons.map(button => {
        const { x, y, width, height } = button!.getBoundingClientRect();
        return button!.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }),
    }), handles);
    expect(noticeVisible, 'the session notification should still be visible when checking the controls').toBe(true);
    const blocked = Object.keys(controls).filter((_, index) => !receivesTap[index]);
    expect(blocked, 'the session notification should leave the centre of every control tappable').toEqual([]);
  }

  async unlockDuringSessionNotification() {
    const unlock = this.page.getByRole('button', { name: 'Unlock Visualizer View' });
    await this.expectTappableDuringSessionNotification({ 'Diagram lock': unlock });
    await unlock.tap();
    await expect(this.page.getByRole('button', { name: 'Lock Visualizer View', exact: true }),
      'tapping the lock should unlock the diagram').toBeVisible();
  }

  async createFolderDuringSessionNotification() {
    const toolbarButton = (name: string) => this.panels.Files.getByRole('button', { name, exact: true });
    const createFolder = toolbarButton('Create new folder');
    await this.expectTappableDuringSessionNotification({
      'Create new file': toolbarButton('Create new file'),
      'Create new folder': createFolder,
      'Delete this file': toolbarButton('Delete this file'),
    });
    await createFolder.tap();
    await expect(this.page.getByRole('dialog').getByText('Create New Folder'),
      'tapping Create new folder should open its dialog').toBeVisible();
  }

  async expectTourStep(step: number) {
    const next = this.page.getByRole('button', { name: `Next (${step} of ` });
    await expect(next, `the mobile debugger tour should reach step ${step}`).toBeVisible();
    return next;
  }

  async advanceTour(...steps: number[]) {
    for (const step of steps) {
      const next = await this.expectTourStep(step);
      await next.click();
    }
  }

  private async openTourFolder(name: string) {
    await this.panels.Files.getByText(name, { exact: true }).click();
  }

  async skipTour() {
    await this.page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(this.page.getByRole('alertdialog'), 'Skip should dismiss the debugger tour').toBeHidden();
  }

  async select(name: Pane) {
    await this.button(name).click();
    await this.expectPane(name);
  }

  fileButton(name: string) {
    return this.panels.Files.getByRole('button', { name, exact: true }).and(this.page.locator('button'));
  }

  async expectPane(active: Pane) {
    const width = this.page.viewportSize()!.width;
    const context = `${width}px debugger showing ${active}`;
    for (const name of panes) {
      const button = this.button(name);
      await expect(button, `${context} should mark only ${active} as pressed`).toHaveAttribute(
        'aria-pressed', String(active === name),
      );
      await expect(button, `${context} should keep ${name} reachable`).toBeInViewport({ ratio: 0.99 });
      const panel = this.panels[name];
      await expect(panel, `${context} should keep ${name} mounted`).toBeAttached();
      await expect(panel, `${context} should display only ${active}`).toBeVisible({ visible: active === name });
    }

    const panel = this.panels[active];
    await expect(panel, `${context} should fit on screen`).toBeInViewport({ ratio: 0.99 });
    const box = await boxOf(panel, context);
    expect(box.right - box.left, `${context} should use the available width`).toBeGreaterThanOrEqual(width * 0.9);
    await expectNoHorizontalOverflow(this.page, context);

    const controls = {
      compile: this.debuggerPage.compileButton,
      play: this.playButton,
      back: this.debuggerPage.stepBackButton,
      forward: this.debuggerPage.stepForwardButton,
    };
    for (const [name, control] of Object.entries(controls)) {
      await expect(control, `${context} should keep ${name} in view`).toBeInViewport({ ratio: 0.99 });
    }
  }

  async expectUsableCode() {
    const width = this.page.viewportSize()!.width;
    const text = this.panels.Code.locator('.ace_scroller');
    await expect(text, 'hello.c should render in the phone editor').toContainText('hello from structs');
    await expect(text, 'the editable area should fit on screen').toBeInViewport({ ratio: 0.99 });
    const editor = await boxOf(text, 'hello.c source');
    expect(editor.right - editor.left, 'source after the gutter should fill most of the phone').toBeGreaterThan(width * 0.75);
    const output = this.debuggerPage.console;
    await expect(output, 'the console should fit below the source').toBeInViewport({ ratio: 0.99 });
    const consoleBox = await boxOf(output, 'hello.c console');
    expect(consoleBox.top, 'the console should not cover the editor').toBeGreaterThanOrEqual(editor.bottom);
    expect(consoleBox.right - consoleBox.left, 'the console should span the phone').toBeGreaterThan(width * 0.9);
    expect(consoleBox.bottom - consoleBox.top, 'the console should fit several lines of output').toBeGreaterThan(80);
  }

  async expectDesktop() {
    const context = `${this.page.viewportSize()!.width}px desktop debugger`;
    for (const name of panes) {
      await expect(this.button(name), `${context} should hide the ${name} switch`).toBeHidden();
      await expect(this.panels[name], `${context} should show ${name} alongside the other panes`).toBeVisible();
      await expect(this.panels[name], `${context} should fit ${name} on screen`).toBeInViewport({ ratio: 0.99 });
    }
    const files = await boxOf(this.panels.Files, context);
    const code = await boxOf(this.panels.Code, context);
    const variables = await boxOf(this.panels.Variables, context);
    const diagram = await boxOf(this.panels.Diagram, context);
    expect(files.right, `${context} should keep Files left of Code`).toBeLessThanOrEqual(code.left);
    expect(code.right, `${context} should keep Code left of Variables and Diagram`).toBeLessThanOrEqual(
      Math.min(variables.left, diagram.left),
    );
    expect(variables.bottom, `${context} should stack Variables above Diagram`).toBeLessThanOrEqual(diagram.top);
  }
}
