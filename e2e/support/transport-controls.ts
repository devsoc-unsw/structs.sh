import { expect, type Locator, type Page } from '@playwright/test';
import type { Box } from './page-fit';

const STEP = /^\s*Step (\d+) of (\d+)\s*$/;

/** The playback's step readout as numbers: `Step 3 of 7` is { step: 3, of: 7 }; `No steps yet` (or anything else) is null. */
export const parseStep = (text: string): { step: number; of: number } | null => {
  const match = text.match(STEP);
  return match ? { step: Number(match[1]), of: Number(match[2]) } : null;
};

/** The step readout is at the run's last step: `Step N of N`. */
export const isLastStep = (text: string): boolean => {
  const at = parseStep(text);
  return at !== null && at.step === at.of;
};

/**
 * The playback controls every visualiser and /crumbs share: the `Playback` toolbar (Play, Pause,
 * Replay, Previous step, Next step, Back to the start, Skip to the end), the `Animation progress`
 * slider and the `Speed` picker. `VisualiserPage` and `CrumbsPage` expose this as `transport`, so a
 * redesign of these controls changes this file only.
 */
export class TransportControls {
  constructor(private readonly page: Page) {}

  // ---------------------------------------------------------------- locators

  get toolbar(): Locator {
    return this.page.getByRole('toolbar', { name: 'Playback' });
  }

  button(name: string): Locator {
    return this.toolbar.getByRole('button', { name });
  }

  get timeline(): Locator {
    return this.page.getByRole('slider', { name: 'Animation progress' });
  }

  get speedPicker(): Locator {
    return this.page.getByRole('combobox', { name: 'Speed' });
  }

  /** The open Speed menu: the listbox of speeds the Speed picker shows. */
  get speedMenu(): Locator {
    return this.page.locator('[role="listbox"][aria-label="Speed"]');
  }

  // ---------------------------------------------------------------- reading

  /** How far through the animation playback is, from 0 to 100 (not rounded). */
  async progress(context?: string): Promise<number> {
    const prefix = context ? `${context}: ` : '';
    await expect(this.timeline, `${prefix}Animation progress slider should be visible when reading playback progress`).toBeVisible();
    const ariaNow = await this.timeline.getAttribute('aria-valuenow');
    if (ariaNow !== null && ariaNow.trim() !== '') return Number(ariaNow);
    return Number(await this.timeline.inputValue());
  }

  async roundedProgress(context?: string): Promise<number> {
    return Math.round(await this.progress(context));
  }

  /** The first of Play, Pause or Replay the toolbar shows, and whether it is enabled; null when it shows none. */
  async playButton(): Promise<{ name: 'Play' | 'Pause' | 'Replay'; enabled: boolean } | null> {
    return this.toolbar.getByRole('button', { name: /^(Play|Pause|Replay)$/ }).evaluateAll((elements) => {
      for (const el of elements) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
        if (name !== 'Play' && name !== 'Pause' && name !== 'Replay') continue;
        const disabled =
          el.hasAttribute('disabled') ||
          el.getAttribute('aria-disabled') === 'true' ||
          el.closest('[aria-disabled="true"]') !== null;
        return { name, enabled: !disabled };
      }
      return null;
    });
  }

  // ---------------------------------------------------------------- buttons

  async play(): Promise<void> {
    await this.clickWhenReady(this.button('Play'), 'Play button in Playback toolbar', 'resuming playback');
  }

  async pause(): Promise<void> {
    await this.clickWhenReady(this.button('Pause'), 'Pause button in Playback toolbar', 'pausing playback');
  }

  async replay(): Promise<void> {
    await this.clickWhenReady(this.button('Replay'), 'Replay button in Playback toolbar', 'replaying the animation');
  }

  async stepForward(): Promise<void> {
    await this.clickWhenReady(this.button('Next step'), 'Next step button in Playback toolbar', 'stepping forward');
  }

  async stepBack(): Promise<void> {
    await this.clickWhenReady(this.button('Previous step'), 'Previous step button in Playback toolbar', 'stepping back');
  }

  /** Clicks `Back to the start` without waiting for the timeline, for checks that read the drawing only. */
  async clickBackToStart(): Promise<void> {
    await this.clickWhenReady(
      this.button('Back to the start'),
      'Back to the start button in Playback toolbar',
      'rewinding playback to the start',
    );
  }

  /** Clicks `Back to the start`, waits for Animation progress to reach 0, then lets two frames draw. */
  async rewind(): Promise<void> {
    await this.clickBackToStart();
    await expect
      .poll(() => this.progress(), { message: 'Back to the start should move Animation progress to 0' })
      .toBe(0);
    await this.page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
  }

  /**
   * `rewind`, but first waits until a tap at the centre of `Back to the start` would land on it where the page
   * is now: its centre inside the window and the button (or something in it) on top there. So the click can't
   * scroll the page, and can't interrupt a scroll the page is making.
   */
  async rewindWhereShown(context: string): Promise<void> {
    const button = this.button('Back to the start');
    await expect
      .poll(
        () =>
          button.evaluate((el) => {
            const box = el.getBoundingClientRect();
            const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
            if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return `its centre (${Math.round(x)}, ${Math.round(y)}) is outside the ${window.innerWidth}x${window.innerHeight} window`;
            const top = document.elementFromPoint(x, y);
            if (top && el.contains(top)) return 'tappable';
            return `${top ? `<${top.tagName.toLowerCase()}${top.getAttribute('aria-label') ? ` aria-label="${top.getAttribute('aria-label')}"` : ''}>` : 'nothing'} is on top at its centre (${Math.round(x)}, ${Math.round(y)})`;
          }),
        { message: `${context}: before pressing Back to the start, a tap at its centre should land on it without scrolling (received what is wrong)`, timeout: 10_000 },
      )
      .toBe('tappable');
    await this.rewind();
  }

  /** Clicks `Skip to the end` and waits for rounded Animation progress to reach 100. */
  async skipToEnd(context?: string): Promise<void> {
    const prefix = context ? `${context}: ` : '';
    await this.clickWhenReady(
      this.button('Skip to the end'),
      `${prefix}Skip to the end button in Playback toolbar`,
      'skipping to the end of playback',
    );
    await expect
      .poll(() => this.roundedProgress(context), {
        message: `${prefix}Skip to the end should move rounded Animation progress to 100`,
      })
      .toBe(100);
  }

  /** Clicks the `Animation progress` slider's track at `fraction` (0 to 1) of its length, as a player seeking does. */
  async seek(fraction: number, context: string): Promise<void> {
    const at = `${Math.round(fraction * 100)}%`;
    await expect(this.timeline, `${context}: the Animation progress slider should be enabled before clicking it at ${at}`).toBeEnabled();
    const track = this.page.locator('[data-slot="slider-control"]').filter({ has: this.timeline });
    await track.scrollIntoViewIfNeeded();
    const box = await track.boundingBox();
    if (!box) throw new Error(`${context}: the Animation progress slider has no bounding box, so it can't be clicked at ${at}`);
    await this.page.mouse.click(box.x + box.width * fraction, box.y + box.height / 2);
  }

  // ------------------------------------------------------------------ speed

  /** The speeds on offer, as multipliers of the default speed. */
  async speeds(): Promise<number[]> {
    await this.clickWhenReady(this.speedPicker, 'Speed combobox', 'listing playback speeds');
    const options = await this.page.getByRole('option').allTextContents();
    await this.page.keyboard.press('Escape');
    return options.map((option) => parseFloat(option));
  }

  async setSpeed(speed: number): Promise<void> {
    await this.clickWhenReady(this.speedPicker, 'Speed combobox', `selecting ${speed}× playback speed`);
    await this.clickWhenReady(
      this.page.getByRole('option', { name: `${speed}×`, exact: true }),
      `Speed option "${speed}×"`,
      `selecting ${speed}× playback speed`,
    );
  }

  /** The selected speed, as a multiplier of the default speed. */
  async speed(): Promise<number> {
    await expect(this.speedPicker, 'Speed combobox should be visible when reading the selected playback speed').toBeVisible();
    return parseFloat((await this.speedPicker.textContent()) ?? '');
  }

  /** Scrolls the Speed picker into view (`center`: middle of the window), instantly, then lets two frames draw. */
  async positionSpeedPicker(place: 'visible' | 'center'): Promise<void> {
    await this.speedPicker.evaluate((el, block: ScrollLogicalPosition) => el.scrollIntoView({ block, behavior: 'instant' }), place === 'center' ? 'center' : 'nearest');
    await this.page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  }

  /** Opens the Speed menu, waits for it to settle, and measures the window, trigger, menu, scrolling, and each option's hit test. */
  async openSpeedMenuLayout(context: string): Promise<SpeedMenuLayout> {
    await this.clickWhenReady(this.speedPicker, `${context}: Speed combobox`, 'opening the Speed menu');
    await expect(this.speedMenu, `${context}: clicking the Speed combobox should open the Speed listbox`).toBeVisible();
    let last = '';
    await expect
      .poll(
        async () => {
          const now = await this.speedMenu.evaluate((el) => {
            const b = el.getBoundingClientRect();
            return `${b.left},${b.top},${b.right},${b.bottom},${getComputedStyle(el).opacity}`;
          });
          const settled = now === last && now.endsWith(',1');
          last = now;
          return settled;
        },
        { message: `${context}: the Speed listbox should stop moving and be fully opaque after opening (received whether it had)` },
      )
      .toBe(true);
    const { x, y, width, height } = (await this.speedPicker.boundingBox()) ?? { x: NaN, y: NaN, width: NaN, height: NaN };
    const trigger: Box = { left: x, top: y, right: x + width, bottom: y + height };
    return this.speedMenu.evaluate((menu, triggerBox) => {
      const boxOf = (el: Element) => {
        const b = el.getBoundingClientRect();
        return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      };
      const [w, h] = [window.innerWidth, window.innerHeight];
      const options = [...menu.querySelectorAll('[role="option"]')].map((el) => {
        const box = boxOf(el);
        const [cx, cy] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
        const at = `its centre (${Math.round(cx)}, ${Math.round(cy)})`;
        const label = (el.textContent ?? '').trim();
        if (cx < 0 || cy < 0 || cx >= w || cy >= h) return { label, box, clickable: false, hit: `${at} is outside the ${w}x${h} window` };
        const top = document.elementFromPoint(cx, cy);
        if (top && el.contains(top)) return { label, box, clickable: true, hit: 'the option' };
        const name = top ? `<${top.tagName.toLowerCase()}${top.getAttribute('aria-label') ? ` aria-label="${top.getAttribute('aria-label')}"` : ''}> "${(top.textContent ?? '').trim().slice(0, 30)}"` : 'nothing';
        return { label, box, clickable: false, hit: `${name} is on top at ${at}` };
      });
      return { viewport: { width: w, height: h }, trigger: triggerBox, menuBox: boxOf(menu), scrolls: menu.scrollHeight > menu.clientHeight + 1, options };
    }, trigger);
  }

  /** Checks `${speed}×` in the open Speed menu is tappable (scrolling the list first if `scroll`), taps it, and waits for closure. */
  async pickOpenSpeed(speed: number, context: string, { scroll = false } = {}): Promise<void> {
    const label = `${speed}×`;
    const option = this.speedMenu.getByRole('option', { name: label, exact: true });
    await expect(option, `${context}: the open Speed listbox should show the option "${label}"`).toBeVisible();
    if (scroll) await option.scrollIntoViewIfNeeded();
    const target = await option.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
      const inside = x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight;
      const top = inside ? document.elementFromPoint(x, y) : null;
      return { x, y, onTop: top !== null && el.contains(top), window: `${window.innerWidth}x${window.innerHeight}` };
    });
    expect(
      target.onTop,
      `${context}: a tap at the centre (${Math.round(target.x)}, ${Math.round(target.y)}) of Speed option "${label}" should land on it without scrolling, inside the ${target.window} window; received whether it does`,
    ).toBe(true);
    await this.page.mouse.click(target.x, target.y);
    await expect(this.speedMenu, `${context}: picking Speed option "${label}" should close the Speed listbox`).toBeHidden();
    await expect
      .poll(() => this.speed(), { message: `${context}: after picking "${label}", the Speed combobox should show ${speed}× (received its speed)` })
      .toBe(speed);
  }

  // ---------------------------------------------------------------- helpers

  private async clickWhenReady(locator: Locator, label: string, action: string): Promise<void> {
    await expect(locator, `${label} should be visible before ${action}`).toBeVisible();
    await expect(locator, `${label} should be enabled before ${action}`).toBeEnabled();
    await locator.click();
  }
}

export type SpeedMenuLayout = {
  viewport: { width: number; height: number };
  trigger: Box;
  menuBox: Box;
  scrolls: boolean;
  options: Array<{ label: string; box: Box; clickable: boolean; hit: string }>;
};
