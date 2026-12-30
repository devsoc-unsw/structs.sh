import { expect } from '@playwright/test';
import type { DebuggerPage } from './debugger-page';

/** The ways joyride lets the user dismiss a tour step. */
export const dismissals = ['the X', 'Escape', 'a click on the overlay'] as const;
export type Dismissal = (typeof dismissals)[number];

/** How many samples in a row, 100ms apart, the tour must stay gone to count as ended. */
const CLOSED_SAMPLES = 10;

/** Drives the debugger's onboarding tour (react-joyride). */
export class DebuggerTour {
  constructor(private readonly debuggerPage: DebuggerPage) {}

  private get page() {
    return this.debuggerPage.page;
  }

  private get parts() {
    return {
      tooltip: this.page.getByRole('alertdialog'),
      beacon: this.page.locator('.react-joyride__beacon'),
      overlay: this.page.locator('.react-joyride__overlay'),
    };
  }

  /** The open tooltip's title. */
  get heading() {
    return this.parts.tooltip.getByRole('heading');
  }

  /** A first visit: nothing in localStorage, so the tour starts by itself. */
  async openFirstVisit() {
    await this.page.goto('/debugger');
  }

  async restart() {
    await this.page.getByRole('button', { name: 'Start Onboardings' }).click();
  }

  /** Clicks Next on step `step`, counted from 1. */
  async next(step: number) {
    await this.page.getByRole('button', { name: `Next (${step} of ` }).click();
  }

  async dismiss(how: Dismissal) {
    switch (how) {
      case 'the X':
        await this.parts.tooltip.getByRole('button', { name: 'Close', exact: true }).click();
        return;
      case 'Escape':
        await this.page.keyboard.press('Escape');
        return;
      case 'a click on the overlay': {
        // Bottom-left corner: away from the centred welcome tooltip and from the navbar's spotlight.
        const box = await this.parts.overlay.boundingBox();
        expect(box, 'the tour should show its overlay before it is clicked').not.toBeNull();
        await this.page.mouse.click(box!.x + 10, box!.y + box!.height - 10);
        return;
      }
      default:
        return how satisfies never;
    }
  }

  /** Which of tooltip, beacon and overlay are on screen, or 'nothing'. */
  private async shown() {
    const visible = await Promise.all(
      Object.entries(this.parts).map(async ([name, part]) => ((await part.isVisible()) ? name : null)),
    );
    return visible.filter((name) => name !== null).join(' + ') || 'nothing';
  }

  /**
   * The tooltip, beacon and overlay are all gone, and stay gone: a beacon for the next
   * step can take a moment to appear after the tooltip closes.
   */
  async expectEnded(context: string) {
    await expect(this.parts.tooltip, `${context}: the tooltip should close`).toBeHidden();
    const samples: string[] = [];
    await expect
      .poll(
        async () => {
          samples.push(await this.shown());
          return samples.slice(-CLOSED_SAMPLES);
        },
        {
          message: `${context}: the last ${CLOSED_SAMPLES} samples of what the tour shows should all be nothing (no beacon left for the next step)`,
          intervals: [100],
        },
      )
      .toEqual(Array<string>(CLOSED_SAMPLES).fill('nothing'));
  }
}
