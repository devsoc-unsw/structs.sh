import '@fontsource-variable/fredoka';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import logo from '@/assets/img/structs.png';
import hero from '@/landing/HeroSection.module.css';
import landing from '@/landing/Landing.module.css';
import type { ListOperation } from '@/Services/challenges/challenges';
import { ArrowLeftIcon } from '@/ui/icons';
import { Theme, ThemeToggle, useTheme } from '@/ui/theme';
import { OperationBuilder } from './OperationBuilder';
import { Play } from './Play';
import ChallengeArray from './ChallengeArray';
import { ChallengeIntro } from './ChallengeIntro';
import { ChallengeRig } from './ChallengeStages';
import {
  HISTORY_STORAGE_KEY,
  isIsoDate,
  loadHistory,
  type PersistOutcome,
  persistChallengeTriesLocked,
  SavedTry,
  savedTriesForChallenge,
  streakForChallenge,
} from './history';
import { historyReducer, initHistoryState } from './historyState';
import type { ArrayChallenge, Challenge, IndexDriftChallenge } from './challenge';
import type { PlayInput } from './playMachine';
import { stagePlanFor } from './templates';
import { useChallenge } from './useChallenge';
import type { ExternalSync } from './useSavedTries';
import styles from './Daily.module.css';

/** What `Play` needs to resume today's tries and save new ones. */
type Progress = {
  initialTries: SavedTry[];
  externalSync: ExternalSync;
  onAcknowledgeSync: () => void;
  streak?: number;
  /** Saves tries at Run; the page (streak badge, tries) catches up when `onTriesShown` runs at run end. */
  onRecordTries: (tries: SavedTry[]) => Promise<PersistOutcome>;
  onTriesShown: () => void;
};

type ViewProps<P> = { challenge: P; theme: Theme; progress: Progress };

const lastInput = (progress: Progress) => progress.initialTries.at(-1)?.input;

/** A copy of `input`'s arrangement when it fills `challenge`'s slots, or undefined. */
const fittingArrangement = (challenge: ArrayChallenge, input: PlayInput | undefined) =>
  input?.kind === 'arrangement' && input.arrangement.length === challenge.values.length
    ? [...input.arrangement]
    : undefined;

/** The last arrangement tried today, or the challenge's own when none fits. */
const restoredValues = (challenge: ArrayChallenge, progress: Progress) =>
  fittingArrangement(challenge, lastInput(progress)) ?? challenge.values;

const swapValues = (values: number[], a: number, b: number) =>
  values.map((value, index) => (index === a ? values[b] : index === b ? values[a] : value));

const ArrayChallengeView = ({ challenge, theme, progress }: ViewProps<ArrayChallenge>) => {
  const [values, setValues] = useState(() => restoredValues(challenge, progress));
  const [fixed] = useState(() => new Set(challenge.fixed));
  const [plan] = useState(() => stagePlanFor(challenge));

  return (
    <ChallengeRig plan={plan} theme={theme} values={values}>
      {(rig) => (
        <Play
          challenge={challenge}
          rig={rig}
          theme={theme}
          {...progress}
          input={{ kind: 'arrangement', arrangement: values }}
          onRestoreInput={(restored) => {
            const arrangement = fittingArrangement(challenge, restored);
            if (arrangement) setValues(arrangement);
          }}
          editor={(frozen, redraw) => (
            <ChallengeArray
              values={values}
              fixed={fixed}
              frozen={frozen}
              onSwap={(a, b) => {
                setValues((current) => swapValues(current, a, b));
                redraw(swapValues(values, a, b));
              }}
            />
          )}
        />
      )}
    </ChallengeRig>
  );
};

const IndexDriftView = ({ challenge, theme, progress }: ViewProps<IndexDriftChallenge>) => {
  const [operations, setOperations] = useState<ListOperation[]>(() => {
    const input = lastInput(progress);
    return input?.kind === 'operations' ? [...input.operations] : [];
  });
  const [plan] = useState(() => stagePlanFor(challenge));

  return (
    <ChallengeRig plan={plan} theme={theme} values={challenge.start}>
      {(rig) => (
        <Play
          challenge={challenge}
          rig={rig}
          theme={theme}
          {...progress}
          input={{ kind: 'operations', operations }}
          onRestoreInput={(restored) => {
            if (restored.kind === 'operations') setOperations([...restored.operations]);
          }}
          editor={(frozen, redraw) => (
            <OperationBuilder
              start={challenge.start}
              target={challenge.target}
              operations={operations}
              frozen={frozen}
              onChange={(next) => {
                setOperations(next);
                redraw(challenge.start);
              }}
            />
          )}
        />
      )}
    </ChallengeRig>
  );
};

const ChallengeView = ({ challenge, theme }: { challenge: Challenge; theme: Theme }) => {
  const [historyState, dispatchHistory] = useReducer(historyReducer, challenge, initHistoryState);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === HISTORY_STORAGE_KEY) {
        const nextHistory = loadHistory();
        dispatchHistory({
          type: 'storage-changed',
          history: nextHistory,
          tries: savedTriesForChallenge(nextHistory, challenge),
        });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [challenge]);

  const acknowledgeSync = useCallback(() => dispatchHistory({ type: 'ack-external-sync' }), []);
  const dated = isIsoDate(challenge.date);
  const initialTries = savedTriesForChallenge(historyState.history, challenge);
  const streak = dated ? streakForChallenge(historyState.history, challenge) : undefined;
  const progress: Progress = {
    initialTries,
    externalSync: historyState.externalSync,
    onAcknowledgeSync: acknowledgeSync,
    streak,
    onRecordTries: async (tries) => {
      const outcome = await persistChallengeTriesLocked(challenge, tries);
      dispatchHistory({
        type: 'recorded',
        tries: savedTriesForChallenge(outcome.history, challenge),
      });
      return outcome;
    },
    onTriesShown: () => {
      const nextHistory = loadHistory();
      dispatchHistory({
        type: 'shown',
        history: nextHistory,
        tries: savedTriesForChallenge(nextHistory, challenge),
      });
    },
  };

  return (
    <>
      <ChallengeIntro challenge={challenge} streak={streak} />
      {challenge.template === 'linked-list-index-drift' ? (
        <IndexDriftView challenge={challenge} theme={theme} progress={progress} />
      ) : (
        <ArrayChallengeView challenge={challenge} theme={theme} progress={progress} />
      )}
    </>
  );
};

const NOTICES = {
  unreachable: 'Can’t reach the challenge server right now. Check your connection and try again.',
  unavailable: 'Today’s challenge isn’t ready yet. Check back soon.',
  error: 'Couldn’t load today’s challenge. Try again in a moment.',
} as const;

/** Why the challenge didn't load, with a button that asks the server again. */
const Notice = ({ text, retry }: { text: string; retry: () => void }) => (
  <div className={styles.notice}>
    <p role="alert">{text}</p>
    <button type="button" className={`${landing.secondary} ${styles.action}`} onClick={retry}>
      Try again
    </button>
  </div>
);

const hasInAppHistory = () => {
  if (typeof window === 'undefined') return false;
  const state = window.history.state as { idx?: unknown } | null;
  return typeof state?.idx === 'number' && state.idx > 0;
};

const Daily = () => {
  const theme = useTheme();
  const navigate = useNavigate();
  const { state, retry } = useChallenge();

  const goBack = () => {
    if (hasInAppHistory()) navigate(-1);
    else navigate('/');
  };

  return (
    <div className={`${landing.page} ${styles.page}`} data-theme={theme}>
      <title>Daily challenge | structs.sh</title>
      <header className={`${hero.header} ${styles.header}`}>
        <button type="button" className={styles.back} onClick={goBack}>
          <ArrowLeftIcon size={17} />
          <span>Go back</span>
        </button>
        <Link to="/" className={`${hero.brand} ${styles.brand}`} aria-label="structs.sh home">
          <img src={logo} alt="" width={36} height={36} />
          <span>structs.sh</span>
        </Link>
        <ThemeToggle className={`${hero.themeToggle} ${styles.themeToggle}`} />
      </header>
      <main className={styles.main}>
        {state.status === 'loading' && <p>Loading today’s challenge…</p>}
        {(state.status === 'unreachable' ||
          state.status === 'unavailable' ||
          state.status === 'error') && <Notice text={NOTICES[state.status]} retry={retry} />}
        {state.status === 'ready' && (
          <ChallengeView
            key={`${state.challenge.template}-${state.challenge.number}-${state.challenge.date ?? 'undated'}`}
            challenge={state.challenge}
            theme={theme}
          />
        )}
      </main>
    </div>
  );
};

export default Daily;
