import { ReactNode, useEffect, useReducer, useRef } from 'react';
import landing from '@/landing/Landing.module.css';
import { ListOperation, loadCrumbs } from '@/Services/crumbs/crumbs';
import { Theme } from '@/ui/theme';
import Transport from '@/visualiser/Transport';
import { PlaybackContext } from '@/visualiser/playback';
import { usePrefersReducedMotion } from '@/visualiser/useVisualiser';
import { MobileHud, StepCard } from './CrumbCards';
import { MAX_TRIES, playReducer, restoredPlayState, sharedScores } from './playMachine';
import { messageFor, mobileOutcomeOf } from './playMessages';
import { isRunnable } from './operations';
import { CrumbStages } from './CrumbStages';
import { ArrayCrumb, IndexDriftCrumb, shareText } from './crumb';
import { Rig, useCompletedRunId, useReadoutValue, useStageSnapshot } from './rig';
import { ScoreCard } from './ScoreCard';
import { TargetTree } from './TargetTree';
import { readoutsFor, valuesForInput } from './templates';
import { useHeldTry } from './useHeldTry';
import { SavedTriesProps, useSavedTries } from './useSavedTries';
import { useRunSync } from './useRunSync';
import { stageRunOf, useStageRun } from './useStageRun';
import styles from './Crumbs.module.css';

/** Draws `values` on every stage now, as after a swap. */
type Redraw = (values: number[]) => void;

type PlayBaseProps = SavedTriesProps & {
  rig: Rig;
  theme: Theme;
  /** The player's input: the swappable array, or the operation builder. */
  editor: (frozen: boolean, redraw: Redraw) => ReactNode;
  /** Days in a row finished, shown in the share text. */
  streak?: number;
};

type PlayProps = PlayBaseProps &
  (
    | { crumb: ArrayCrumb; input: { kind: 'arrangement'; arrangement: number[] } }
    | { crumb: IndexDriftCrumb; input: { kind: 'operations'; operations: ListOperation[] } }
  );

/** The game itself: the player's input, the stages, the actions, and the score cards. */
export const Play = (props: PlayProps) => {
  const { crumb, rig, theme, input, editor, storedTries, streak, onRecordTries, onRestoreInput } =
    props;
  const completedRunId = useCompletedRunId(rig);
  const [firstStage] = rig.stages;
  const trace = useStageSnapshot(firstStage, (s) => s.trace);
  const values = valuesForInput(crumb, input);
  const readouts = readoutsFor(crumb, values);
  const primaryValue = useReadoutValue(rig, readouts.primary.value);
  const [play, dispatch] = useReducer(
    playReducer,
    storedTries.map((saved) => saved.score),
    restoredPlayState
  );
  const runner = useRef<HTMLDivElement>(null);
  const runButton = useRef<HTMLButtonElement>(null);
  const skipButton = useRef<HTMLButtonElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const savedTries = useRef(storedTries);
  const lastTry = storedTries.at(-1);
  const { stageTheme, draw, start, showEnded } = useStageRun({
    rig,
    theme,
    restored: lastTry && stageRunOf(crumb, lastTry.input),
  });

  const { hold, follow, held, releaseHeld } = useHeldTry(crumb, savedTries, onRecordTries);
  const sync = useRunSync({
    crumb,
    rig,
    play,
    dispatch,
    start,
    draw,
    showEnded,
    onRestoreInput,
    follow,
  });
  const { saveFailed } = useSavedTries({
    ...props,
    play,
    dispatch,
    showEnded: sync.showEnded,
    savedTries,
    held,
    releaseHeld,
  });

  useEffect(() => {
    loadCrumbs().catch(() => {});
  }, []);

  const busy = play.stage === 'running' || play.stage === 'scoring';
  const ended = play.stage === 'ended';
  const mobileOutcome = mobileOutcomeOf(play, crumb, busy);
  const unrunnable =
    crumb.template === 'linked-list-index-drift' &&
    input.kind === 'operations' &&
    !isRunnable(crumb.start.length, input.operations);

  const runWantsSkipFocus = play.stage === 'running' && play.focusSkip;
  useEffect(() => {
    if (runWantsSkipFocus) skipButton.current?.focus({ preventScroll: true });
  }, [runWantsSkipFocus]);

  useEffect(() => {
    if (play.stage === 'running' && completedRunId === play.runId) {
      const skipFocused = document.activeElement === skipButton.current;
      dispatch({ type: 'animation-completed', runId: play.runId, skipFocused });
    }
  }, [play, completedRunId]);

  // Skip loses the focus once disabled; when scoring ends, Run is enabled
  // again or Share is shown, so the cleanup hands the focus to it.
  const returnFocus = play.stage === 'scoring' && play.returnFocus;
  useEffect(() => {
    if (!returnFocus) return undefined;
    const [bar, skip] = [actions.current, skipButton.current];
    return () => {
      // The first enabled action is Run, or Share once over; none once unmounted.
      const next = bar?.isConnected ? bar.querySelector<HTMLButtonElement>('button:enabled') : null;
      // Chromium drops a disabled button's focus a little later, not at once.
      const focused = document.activeElement;
      if (focused === document.body || focused === skip) next?.focus({ preventScroll: true });
    };
  }, [returnFocus]);

  const run = () => {
    if (unrunnable) return;
    const focusSkip = document.activeElement === runButton.current;
    const runId = start(stageRunOf(crumb, input));
    if (runId === null) return;
    sync.announce(input, play.scores, hold(runId, input));
    dispatch({ type: 'run', input, runId, focusSkip });
    runner.current?.scrollIntoView?.({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
    });
  };

  const share = () => {
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (!clipboard?.writeText) {
      dispatch({ type: 'share-failed' });
      return;
    }
    clipboard
      .writeText(shareText(crumb, sharedScores(play.scores), streak))
      .then(() => dispatch({ type: 'share-copied' }))
      .catch(() => dispatch({ type: 'share-failed' }));
  };

  return (
    <div className={styles.workspace}>
      <div className={styles.playColumn}>
        <div className={styles.panel}>
          <MobileHud
            value={primaryValue}
            goal={crumb.goal}
            comparison={trace?.comparison}
            triesLeft={ended ? 0 : MAX_TRIES - play.scores.length}
            stageTheme={stageTheme}
            outcome={mobileOutcome}
          />
          <div className={styles.tilesZone}>{editor(busy || ended, sync.draw)}</div>
          <div ref={runner} className={styles.runner}>
            <CrumbStages rig={rig} stageTheme={stageTheme} readouts={readouts.others} />
            <PlaybackContext value={sync.playback}>
              <Transport />
            </PlaybackContext>
          </div>
        </div>
        <div ref={actions} className={styles.actions}>
          <button
            ref={runButton}
            type="button"
            className={`${landing.primary} ${styles.action} ${styles.run}`}
            onClick={run}
            onKeyDown={(event) => {
              // A held Enter repeats the press; only a fresh one starts a try.
              if (event.repeat && event.key === 'Enter') event.preventDefault();
            }}
            disabled={busy || ended || unrunnable}
          >
            Run
          </button>
          <button
            ref={skipButton}
            type="button"
            className={`${landing.secondary} ${styles.action}`}
            onClick={sync.playback.finish}
            disabled={play.stage !== 'running'}
          >
            Skip
          </button>
          {ended && (
            <>
              <button
                type="button"
                className={`${landing.secondary} ${styles.action}`}
                onClick={share}
              >
                Share
              </button>
              <span aria-live="polite" className={styles.note}>
                {play.share === 'copied' && 'Copied!'}
                {play.share === 'failed' && 'Couldn’t copy — try again.'}
              </span>
            </>
          )}
        </div>
        {crumb.template !== 'linked-list-index-drift' && (
          <details className={styles.keys}>
            <summary>Keyboard controls</summary>
            <p>
              Press Enter or Space to pick a number. Use Left or Right to swap it with the next
              unlocked one, or Tab to another and press Enter or Space to swap. Escape clears the
              selection.
            </p>
          </details>
        )}
        <span aria-live="polite" className={styles.message}>
          {messageFor(play, crumb)}
        </span>
        {saveFailed && (
          <p role="alert" className={styles.note}>
            Couldn’t save progress to this browser.
          </p>
        )}
      </div>
      <aside className={styles.sidebar}>
        <ScoreCard crumb={crumb} rig={rig} readouts={readouts} play={play} />
        {crumb.template === 'bst-forced-order' && <TargetTree preorder={crumb.targetTree} />}
        {crumb.template === 'quicksort-most-comparisons' && (
          <StepCard trace={trace} stageTheme={stageTheme} />
        )}
      </aside>
    </div>
  );
};
