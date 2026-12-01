import '@fontsource-variable/fredoka';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import logo from '@/assets/img/structs.png';
import hero from '@/landing/HeroSection.module.css';
import landing from '@/landing/Landing.module.css';
import type { ListOperation } from '@/Services/crumbs/crumbs';
import { ArrowLeftIcon } from '@/ui/icons';
import { Theme, ThemeToggle, useTheme } from '@/ui/theme';
import { AboutCrumbs } from './AboutCrumbs';
import { OperationBuilder } from './OperationBuilder';
import { Play } from './Play';
import CrumbArray from './CrumbArray';
import { CrumbIntro } from './CrumbIntro';
import { CrumbRig } from './CrumbStages';
import {
  HISTORY_STORAGE_KEY,
  isIsoDate,
  loadHistory,
  type PersistOutcome,
  persistCrumbTriesLocked,
  SavedTry,
  savedTriesForCrumb,
  streakForCrumb,
} from './history';
import { historyReducer, initHistoryState } from './historyState';
import type { ArrayCrumb, Crumb, IndexDriftCrumb } from './crumb';
import type { PlayInput } from './playMachine';
import { stagePlanFor } from './templates';
import { useCrumb } from './useCrumb';
import type { ExternalSync } from './useSavedTries';
import styles from './Crumbs.module.css';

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

type ViewProps<P> = { crumb: P; theme: Theme; progress: Progress };

const lastInput = (progress: Progress) => progress.initialTries.at(-1)?.input;

/** A copy of `input`'s arrangement when it fills `crumb`'s slots, or undefined. */
const fittingArrangement = (crumb: ArrayCrumb, input: PlayInput | undefined) =>
  input?.kind === 'arrangement' && input.arrangement.length === crumb.values.length
    ? [...input.arrangement]
    : undefined;

/** The last arrangement tried today, or the crumb's own when none fits. */
const restoredValues = (crumb: ArrayCrumb, progress: Progress) =>
  fittingArrangement(crumb, lastInput(progress)) ?? crumb.values;

const swapValues = (values: number[], a: number, b: number) =>
  values.map((value, index) => (index === a ? values[b] : index === b ? values[a] : value));

const ArrayCrumbView = ({ crumb, theme, progress }: ViewProps<ArrayCrumb>) => {
  const [values, setValues] = useState(() => restoredValues(crumb, progress));
  const [fixed] = useState(() => new Set(crumb.fixed));
  const [plan] = useState(() => stagePlanFor(crumb));

  return (
    <CrumbRig plan={plan} theme={theme} values={values}>
      {(rig) => (
        <Play
          crumb={crumb}
          rig={rig}
          theme={theme}
          {...progress}
          input={{ kind: 'arrangement', arrangement: values }}
          onRestoreInput={(restored) => {
            const arrangement = fittingArrangement(crumb, restored);
            if (arrangement) setValues(arrangement);
          }}
          editor={(frozen, redraw) => (
            <CrumbArray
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
    </CrumbRig>
  );
};

const IndexDriftView = ({ crumb, theme, progress }: ViewProps<IndexDriftCrumb>) => {
  const [operations, setOperations] = useState<ListOperation[]>(() => {
    const input = lastInput(progress);
    return input?.kind === 'operations' ? [...input.operations] : [];
  });
  const [plan] = useState(() => stagePlanFor(crumb));

  return (
    <CrumbRig plan={plan} theme={theme} values={crumb.start}>
      {(rig) => (
        <Play
          crumb={crumb}
          rig={rig}
          theme={theme}
          {...progress}
          input={{ kind: 'operations', operations }}
          onRestoreInput={(restored) => {
            if (restored.kind === 'operations') setOperations([...restored.operations]);
          }}
          editor={(frozen, redraw) => (
            <OperationBuilder
              start={crumb.start}
              target={crumb.target}
              operations={operations}
              frozen={frozen}
              onChange={(next) => {
                setOperations(next);
                redraw(crumb.start);
              }}
            />
          )}
        />
      )}
    </CrumbRig>
  );
};

const CrumbView = ({ crumb, theme }: { crumb: Crumb; theme: Theme }) => {
  const [historyState, dispatchHistory] = useReducer(historyReducer, crumb, initHistoryState);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === HISTORY_STORAGE_KEY) {
        const nextHistory = loadHistory();
        dispatchHistory({
          type: 'storage-changed',
          history: nextHistory,
          tries: savedTriesForCrumb(nextHistory, crumb),
        });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [crumb]);

  const acknowledgeSync = useCallback(() => dispatchHistory({ type: 'ack-external-sync' }), []);
  const dated = isIsoDate(crumb.date);
  const initialTries = savedTriesForCrumb(historyState.history, crumb);
  const streak = dated ? streakForCrumb(historyState.history, crumb) : undefined;
  const progress: Progress = {
    initialTries,
    externalSync: historyState.externalSync,
    onAcknowledgeSync: acknowledgeSync,
    streak,
    onRecordTries: async (tries) => {
      const outcome = await persistCrumbTriesLocked(crumb, tries);
      dispatchHistory({
        type: 'recorded',
        tries: savedTriesForCrumb(outcome.history, crumb),
      });
      return outcome;
    },
    onTriesShown: () => {
      const nextHistory = loadHistory();
      dispatchHistory({
        type: 'shown',
        history: nextHistory,
        tries: savedTriesForCrumb(nextHistory, crumb),
      });
    },
  };

  return (
    <>
      <CrumbIntro crumb={crumb} streak={streak} />
      {crumb.template === 'linked-list-index-drift' ? (
        <IndexDriftView crumb={crumb} theme={theme} progress={progress} />
      ) : (
        <ArrayCrumbView crumb={crumb} theme={theme} progress={progress} />
      )}
    </>
  );
};

const NOTICES = {
  unreachable: 'Can’t reach the crumbs server right now. Check your connection and try again.',
  unavailable: 'Today’s crumb isn’t ready yet. Check back soon.',
  error: 'Couldn’t load today’s crumb. Try again in a moment.',
} as const;

/** Why the crumb didn't load, with a button that asks the server again. */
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

const Crumbs = () => {
  const theme = useTheme();
  const navigate = useNavigate();
  const { state, retry } = useCrumb();

  const goBack = () => {
    if (hasInAppHistory()) navigate(-1);
    else navigate('/');
  };

  return (
    <div className={`${landing.page} ${styles.page}`} data-theme={theme}>
      <title>Structs CRUMBS | structs.sh</title>
      <header className={`${hero.header} ${styles.header}`}>
        <button type="button" className={styles.back} onClick={goBack}>
          <ArrowLeftIcon size={17} />
          <span>Go back</span>
        </button>
        <div className={styles.brandRow}>
          <Link to="/" className={`${hero.brand} ${styles.brand}`} aria-label="structs.sh home">
            <img src={logo} alt="" width={36} height={36} />
            <span>structs.sh</span>
          </Link>
          <b className={styles.brandWord}>CRUMBS</b>
          <AboutCrumbs />
        </div>
        <ThemeToggle className={`${hero.themeToggle} ${styles.themeToggle}`} />
      </header>
      <main className={styles.main}>
        {state.status === 'loading' && <p>Loading today’s crumb…</p>}
        {(state.status === 'unreachable' ||
          state.status === 'unavailable' ||
          state.status === 'error') && <Notice text={NOTICES[state.status]} retry={retry} />}
        {state.status === 'ready' && (
          <CrumbView
            key={`${state.crumb.template}-${state.crumb.number}-${state.crumb.date ?? 'undated'}`}
            crumb={state.crumb}
            theme={theme}
          />
        )}
      </main>
    </div>
  );
};

export default Crumbs;
