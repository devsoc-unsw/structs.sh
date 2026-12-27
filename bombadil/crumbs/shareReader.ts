// Share and the clipboard's stand-in on /crumbs (3a.4), shared by the ending
// extractor (endExtractor.ts) and the header keys spec (3a.7d,
// headerKeyReader.ts). Each state it tells the share events (an arrival, a
// stand-in placed by placeClipboard, a Share click by where Share was in the
// state before, or Enter or Space on it as the keys spec says), with their
// words, and only when Share was enabled there; then the watch takes them
// (shareWatch.ts) and the share note and the texts the stand-in was given are
// compared with the page (endChecks.ts, shareDifference) within 1s of each
// shareMove. Words: `placed:<mode>`, `share:<mode>`, `turn:<note>><mode>`,
// `note:<from>><to>`, `deadShare`, `shareWithoutStandIn` and `forgot`. It
// registers no extractor.
import type { State } from '@antithesishq/bombadil/browser';
import { customActionOf } from '../shared/actionOf.ts';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { clickedBox } from './crumbsClicks.ts';
import { shareDifference, type SeenClipboard, type SeenEnd } from './endChecks.ts';
import { FORGET_DAYS, PLACE_CLIPBOARD } from './endCustom.ts';
import type { Days } from './endDays.ts';
import { readEnd, seenClipboard, shareSpot, type ShareSpot } from './endPage.ts';
import type { RunModel } from './runReader.ts';
import { QUIET, shareTransition, type ShareEvent, type ShareWatch } from './shareWatch.ts';

/** Share and the stand-in, as the models carry them. */
export type SharePart = {
  share: ShareWatch;
  /** The stand-in in place for this arrival, or null: Share may only be pressed while there is one. */
  clipboard: SeenClipboard | null;
  /** Where to click Share, or null when it is not there. */
  shareAt: ClickTarget | null;
  shareDifference: string | null;
  /** Changes with every move, Share, stand-in and arrival; null while away. shareWorks is about it. */
  shareMove: string | null;
};

/**
 * What the share reader gives each state: the part for the model, the words
 * of its events and of its check (apart, so a reader can keep its words in
 * order), Share's spot, the end the page shows, how many share events came,
 * and since when its check is open (null while it is not).
 */
export type ShareRead = { part: SharePart; did: string[]; checkDid: string[]; spot: ShareSpot | null; seen: SeenEnd | null; moves: number; openSince: number | null };

/** The run model as far as the share reader needs it. */
type RunPart = Pick<RunModel, 'arrival' | 'move' | 'watch' | 'seen'>;

/** A reader of Share and the stand-in. Each state: the state, the run model, the days the page knows, and whether Enter or Space was pressed on Share. */
export function createShareReader() {
  let share: ShareWatch = QUIET;
  let shareMoves = 0;
  let arrival: string | null = null;
  let arrivalSince = 0;
  let before: { share: ShareSpot | null; clipboard: SeenClipboard | null } = { share: null, clipboard: null };
  let check: Check = NO_CHECK;

  /** The share events of this state, in order, with their words. */
  function shareEvents(state: State, run: RunPart, keyed: boolean, now: number, did: string[]): ShareEvent[] {
    const events: ShareEvent[] = [];
    if (run.arrival !== arrival) {
      arrival = run.arrival;
      arrivalSince = now;
      events.push({ type: 'arrived' });
    }
    const custom = customActionOf(state.lastAction);
    if (custom?.name === FORGET_DAYS) did.push('forgot');
    if (custom?.name === PLACE_CLIPBOARD) {
      did.push(`placed:${String(custom.args[0])}`);
      events.push({ type: 'placed' });
    }
    if (before.share !== null && (keyed || clickedBox(state.lastAction, [before.share.box]) !== null)) {
      const mode = before.clipboard?.mode ?? null;
      if (!before.share.enabled) did.push('deadShare');
      else if (mode === null) did.push('shareWithoutStandIn');
      else {
        did.push(`share:${mode}`, `turn:${share.status}>${mode}`);
        events.push({ type: 'shared', mode });
      }
    }
    return events;
  }

  return (state: State, run: RunPart, known: Days, keyed = false): ShareRead => {
    const now = Date.now();
    const did: string[] = [];
    const wasShare = share;
    for (const event of shareEvents(state, run, keyed, now, did)) {
      share = shareTransition(share, event);
      shareMoves += 1;
    }
    if (wasShare.status !== share.status && wasShare.status !== 'quiet' && share.status !== 'quiet') did.push(`note:${wasShare.status}>${share.status}`);

    const clipboard = run.arrival === null ? null : seenClipboard(state.window, arrivalSince);
    const spot = shareSpot(state.document, state.window);
    before = { share: spot, clipboard };
    const seen = readEnd(state.document, state.window, run.seen, clipboard);
    const difference = shareDifference(run.watch, share, known, seen);
    const shareMove = run.move && `${run.move}:${shareMoves}`;
    const was = check;
    check = checkTransition(check, checkEvent(shareMove, difference !== null, now));
    return {
      part: { share, clipboard, shareAt: spot?.target ?? null, shareDifference: difference, shareMove },
      did,
      checkDid: checkWords('share', was, check),
      spot,
      seen,
      moves: shareMoves,
      openSince: check.status === 'open' ? check.since : null,
    };
  };
}
