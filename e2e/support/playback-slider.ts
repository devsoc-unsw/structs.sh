import { expect, type Locator, type Page } from '@playwright/test';
import { TransportControls } from './transport-controls';

/** Where on the thumb a drag presses: left or right of its centre, by 40% of its width. */
export type Grip = 'left half' | 'right half';

/** Where a drag moves the pointer: 30px beyond one end of the rail, or at a fraction (0 to 1) of its length. */
export type Place = 'past the right end' | 'past the left end' | { fraction: number };

/** The pointer a sent event tells of. */
type SentPointer = Pick<PointerEventInit, 'pointerId' | 'pointerType' | 'isPrimary' | 'button' | 'buttons'>;

/** One frame of the page's clock, as `page.clock` fires animation frames. */
const FRAME_MS = 16;

const describePlace = (place: Place): string =>
  typeof place === 'string' ? place : `${Math.round(place.fraction * 1000) / 10}% along the rail`;

/**
 * A press on the slider's thumb that has not been released yet. `offset` is how far the press is from the
 * thumb's centre, in percent of the rail: the slider keeps that distance between the pointer and the value.
 */
export class SliderDrag {
  constructor(
    private readonly page: Page,
    private readonly rail: { x: number; y: number; width: number },
    readonly offset: number,
    readonly grip: Grip,
    private readonly pressedX: number,
  ) {}

  /** How far beyond the rail's nearer end the press was, in pixels; negative inside it. */
  get overhang(): number {
    return Math.max(this.pressedX - this.rail.x - this.rail.width, this.rail.x - this.pressedX);
  }

  /** Moves the pointer there in 8 steps, still pressed, then lets two frames draw. */
  async moveTo(place: Place): Promise<void> {
    const x =
      place === 'past the right end'
        ? this.rail.x + this.rail.width + 30
        : place === 'past the left end'
          ? this.rail.x - 30
          : this.rail.x + this.rail.width * place.fraction;
    await this.page.mouse.move(x, this.rail.y, { steps: 8 });
    await this.page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  }

  /** Where a slider that showed `shown` at the press should be with the pointer at `fraction` of the rail: as far on as the pointer moved. */
  carriedTo(shown: number, fraction: number): number {
    return shown + fraction * 100 - ((this.pressedX - this.rail.x) / this.rail.width) * 100;
  }

  /** Moves the pointer by a few pixels from where it pressed, still pressed, then lets two frames draw. */
  async nudge(dx: number, dy: number): Promise<void> {
    await this.page.mouse.move(this.pressedX + dx, this.rail.y + dy);
    await this.page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  }

  /** Takes the pointer from the slider in the middle of the drag, as a browser may: moves outside it no longer reach it. */
  async loseCapture(): Promise<void> {
    await this.page.locator('[data-slot="slider-control"]').evaluateAll((controls) => {
      for (const control of controls) for (let id = 0; id < 20; id += 1) if (control.hasPointerCapture(id)) control.releasePointerCapture(id);
    });
  }

  /** Touches the middle of the slider with a second finger, which is not the one that drags. */
  async touchWithSecondFinger(): Promise<void> {
    await this.dispatch([{ type: 'pointerdown', fraction: 0.5, pointer: { pointerId: 12, pointerType: 'touch', isPrimary: false, button: 0, buttons: 1 } }]);
  }

  /** Moves past the right end, back to `fraction` and releases there, all before the page draws. */
  async flickPastRightEndAndBack(fraction: number): Promise<void> {
    const pointer = { pointerId: 1, pointerType: 'mouse', isPrimary: true };
    await this.dispatch([
      { type: 'pointermove', fraction: 1 + 30 / this.rail.width, pointer: { ...pointer, button: -1, buttons: 1 } },
      { type: 'pointermove', fraction, pointer: { ...pointer, button: -1, buttons: 1 } },
      { type: 'pointerup', fraction, pointer: { ...pointer, button: 0, buttons: 0 } },
    ]);
    await this.page.mouse.move(this.rail.x + this.rail.width * fraction, this.rail.y);
    await this.page.mouse.up();
  }

  /** Sends pointer events to the slider in one go, at fractions of the rail. */
  private async dispatch(events: { type: string; fraction: number; pointer: SentPointer }[]): Promise<void> {
    const at = events.map(({ type, fraction, pointer }) => ({
      type,
      init: { ...pointer, bubbles: true, cancelable: true, clientX: this.rail.x + this.rail.width * fraction, clientY: this.rail.y },
    }));
    await this.page
      .locator('[data-slot="slider-control"]')
      .filter({ has: this.page.getByRole('slider', { name: 'Animation progress' }) })
      .evaluate((control, sent) => {
        for (const { type, init } of sent) control.dispatchEvent(new PointerEvent(type, init));
      }, at);
  }

  async release(): Promise<void> {
    await this.page.mouse.up();
  }

  describe(place: Place): string {
    return `thumb pressed by its ${this.grip} (${Math.abs(Math.round(this.offset * 10) / 10)}% of the rail ${this.offset > 0 ? 'right' : 'left'} of its centre) and dragged ${describePlace(place)}`;
  }
}

/**
 * The `Animation progress` slider of the Playback toolbar, driven by its thumb and its keys, and the page's clock
 * for pausing a run a frame or two from one of its ends. Shared by the visualisers and /crumbs.
 */
export class PlaybackSlider {
  readonly transport: TransportControls;

  constructor(readonly page: Page) {
    this.transport = new TransportControls(page);
  }

  private get thumb(): Locator {
    return this.page.locator('[data-slot="slider-thumb"]').filter({ has: this.transport.timeline });
  }

  private get rail(): Locator {
    return this.page.locator('[data-slot="slider-track"]').filter({ has: this.transport.timeline });
  }

  /** The value the slider shows (its range input's value, which the browser keeps on the slider's tenths). */
  async shown(): Promise<number> {
    return Number(await this.transport.timeline.inputValue());
  }

  /** The value the page gives the slider (its `value` attribute), for failure messages. */
  async given(): Promise<string> {
    return (await this.transport.timeline.getAttribute('value')) ?? '(none)';
  }

  /** `shown`, and the value given in brackets when it differs: `18.9 (given 18.891352549889135)`. */
  async describe(): Promise<string> {
    const [shown, given] = [await this.shown(), await this.given()];
    return Number(given) === shown ? `${shown}` : `${shown} (given ${given})`;
  }

  /** Presses the thumb by its left or right half, leaving it pressed. */
  async grab(grip: Grip, context: string): Promise<SliderDrag> {
    await this.rail.scrollIntoViewIfNeeded();
    const thumb = await this.thumb.boundingBox();
    const rail = await this.rail.boundingBox();
    if (!thumb || !rail) throw new Error(`${context}: the Animation progress slider's thumb or rail has no box, so it can't be dragged`);
    const centre = thumb.x + thumb.width / 2;
    const x = centre + (grip === 'right half' ? 0.4 : -0.4) * thumb.width;
    const y = thumb.y + thumb.height / 2;
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    return new SliderDrag(this.page, { x: rail.x, y, width: rail.width }, ((x - centre) / rail.width) * 100, grip, x);
  }

  /** Focuses the slider without moving it and presses `key` on it. */
  async press(key: string): Promise<void> {
    await this.transport.timeline.focus();
    await this.transport.timeline.press(key);
  }

  /** Polls until the slider shows `expected`; the failure gives what it showed last. */
  async expectShown(expected: number, message: string, timeout = 5_000): Promise<void> {
    await expect.poll(() => this.shown(), { message: `${message} (the slider's value as shown)`, timeout, intervals: [50] }).toBe(expected);
  }

  // ------------------------------------------------------------ the page's clock

  /** Holds the page's clock. The page must have been opened after `page.clock.install()`. */
  private async holdClock(): Promise<void> {
    await this.page.clock.pauseAt((await this.page.evaluate(() => Date.now())) + 1_000);
  }

  /** From a paused point, presses Play, lets the page's clock run `frames` frames, presses Pause and lets the clock go again. */
  async playFrames(frames: number): Promise<void> {
    await this.holdClock();
    await this.transport.play();
    for (let frame = 0; frame < frames; frame += 1) await this.page.clock.runFor(FRAME_MS);
    await this.transport.pause();
    await this.page.clock.resume();
  }

  /** From a paused point, presses Play and counts the frames of the page's clock until the run is over (Replay). */
  async framesToEnd(context: string): Promise<number> {
    await this.holdClock();
    await this.transport.play();
    for (let frame = 1; frame <= 5_000; frame += 1) {
      await this.page.clock.runFor(FRAME_MS);
      if ((await this.transport.playButton())?.name === 'Replay') {
        await this.page.clock.resume();
        return frame;
      }
    }
    await this.page.clock.resume();
    throw new Error(`${context}: the run should end within 5000 frames of Play`);
  }
}
