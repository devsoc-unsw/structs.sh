// Bombadil extraction for the end of today's crumb (3a.4): the run model
// (runReader.ts), with the games that come back over taken from the spec's
// own days, and the end: the score card's last words, the streak badge, and
// Share with the clipboard's stand-in (endChecks.ts, shareWatch.ts). The
// days live in sessionStorage under a key of ours (endCustom.ts, DAYS_KEY),
// written when a game ends; the client's own record is never read. The
// streak is checked against the days as the page read them: when its crumb
// was shown, and when a game ended. A Share
// click counts by where Share was in the state before, and only when it was
// enabled there (shareReader.ts). While over, Share must be clickable too
// (blocked), and Shares and stand-ins count as something happening
// (activity).
import { extract, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { storage } from './crumbsClicks.ts';
import { endDifference, streakDifference } from './endChecks.ts';
import { DAYS_KEY } from './endCustom.ts';
import { daysFrom, finishDay, streakOf, type Days } from './endDays.ts';
import { gameWords, gapBefore } from './endPlan.ts';
import { createRunReader, type RunModel } from './runReader.ts';
import { createShareReader, type SharePart } from './shareReader.ts';

export type EndModel = Omit<RunModel, 'waitFor'> & SharePart & {
  /** The replies whose dated crumb is finished, as the spec's days have them. */
  finished: string[];
  endDifference: string | null;
  streakDifference: string | null;
  waitFor: RunModel['waitFor'] | 'end' | 'streak' | 'share';
};

const MAX_WAIT_MS = 6000;

function readDays(win: Window): Days {
  return daysFrom(storage(win)?.getItem(DAYS_KEY) ?? null);
}

function createEndReader(): (state: State) => EndModel {
  let days: Days = {};
  /** The days as the page last read them: forgetDays changes nothing it shows until it is loaded again. */
  let known: Days = {};
  const read = createRunReader((reply) => days[reply] ?? null);
  const readShare = createShareReader();
  /** How this arrival came about, from its word: the crumb may be shown only some states later. */
  let way = 'unknown';
  let checks: { end: Check; streak: Check } = { end: NO_CHECK, streak: NO_CHECK };
  let blockedAt: number | null = null;

  return (state: State): EndModel => {
    const now = Date.now();
    const win = state.window;
    days = readDays(win);
    const run = read(state);
    const did = [...run.did];
    const { watch } = run;

    way = run.did.find((word) => word.startsWith('arrive:'))?.slice('arrive:'.length) ?? way;
    // The page reads the days when its crumb is shown, and again when a game ends.
    if (run.did.some((word) => word.startsWith('reply:'))) known = days;
    // A game that ended now is a day finished.
    if (watch.status === 'over' && run.did.includes('over')) {
      const { reply } = watch.board;
      days = finishDay(days, reply, { values: watch.board.values, tries: watch.tries });
      known = days;
      storage(win)?.setItem(DAYS_KEY, JSON.stringify(days));
      did.push(...gameWords(watch.tries), `finished:${reply}`, `streak:${streakOf(days, reply) ?? 'none'}`);
      if (gapBefore(Object.keys(days), reply)) did.push('gap');
    }
    if (watch.status === 'over' && run.did.some((word) => word.startsWith('reply:'))) {
      did.push(`backOver:${way}`);
      if (watch.tries.at(-1)?.kind === 'missed') did.push('backMissed');
    }

    const shared = readShare(state, run, known);
    did.push(...shared.did);
    const differences = {
      endDifference: endDifference(watch, shared.seen),
      streakDifference: streakDifference(watch, known, shared.seen),
    };
    const was = checks;
    checks = {
      end: checkTransition(checks.end, checkEvent(run.move, differences.endDifference !== null, now)),
      streak: checkTransition(checks.streak, checkEvent(run.move, differences.streakDifference !== null, now)),
    };
    did.push(...checkWords('end', was.end, checks.end), ...checkWords('streak', was.streak, checks.streak), ...shared.checkDid);

    const shareBlocked = watch.status === 'over' && run.path === '/crumbs' && shared.spot?.clickable !== true;
    blockedAt = shareBlocked ? blockedAt ?? now : null;
    const waiting = (check: Check) => check.status === 'open' && now - check.since < MAX_WAIT_MS;
    const waitFor = run.waitFor ?? (waiting(checks.end) ? 'end'
      : waiting(checks.streak) ? 'streak'
        : shared.openSince !== null && now - shared.openSince < MAX_WAIT_MS ? 'share'
          : blockedAt !== null && now - blockedAt < MAX_WAIT_MS ? 'controls'
            : null);
    return {
      ...run,
      ...differences,
      finished: Object.keys(days),
      ...shared.part,
      blocked: run.blocked || shareBlocked,
      activity: run.activity && `${run.activity}:${shared.moves}`,
      waitFor,
      did,
    };
  };
}

/** The run model, the end against it, and what the generator may do. */
export const endCell = extract(createEndReader());
