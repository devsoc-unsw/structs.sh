import type { MobileOutcome } from './CrumbCards';
import { latestMiss, lowerWins, PlayState, reachesGoal, shownScore } from './playMachine';
import type { Crumb } from './crumb';

/** Whether the phone HUD marks the goal reached, the latest try missed, or neither. */
export const mobileOutcomeOf = (play: PlayState, crumb: Crumb, busy: boolean): MobileOutcome => {
  const score = shownScore(play, crumb.template);
  if (score !== undefined && reachesGoal(crumb, score)) return 'goal';
  if (!busy && latestMiss(play) !== undefined) return 'missed';
  return 'none';
};

/** The line under the actions: how the game ended, or a nudge once the goal is reached. */
export const messageFor = (play: PlayState, crumb: Crumb) => {
  if (play.stage === 'score-failed') return 'Couldn’t score that try. Press Run to try again.';
  if (play.stage === 'synced') return 'Updated from another tab.';
  if (play.stage === 'running' || play.stage === 'scoring') return '';
  const lower = lowerWins(crumb.template);
  const score = shownScore(play, crumb.template);
  const reached = score !== undefined && reachesGoal(crumb, score);
  if (play.stage === 'ended') {
    if (score === undefined) return 'Out of tries.';
    const best = lower ? 'lowest' : 'highest';
    return `${reached ? 'You reached the goal!' : 'Out of tries.'} Your ${best} score was ${score}.`;
  }
  if (!reached) return '';
  return lower
    ? 'Goal reached! Try a shorter sequence to go lower.'
    : 'Goal reached! Swap and run again to go higher.';
};
