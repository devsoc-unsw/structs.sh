import { ReactNode, useEffect, useReducer } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { isChallengesLoaded, loadChallenges } from '@/Services/challenges/challenges';
import { CanvasTheme } from '@/visualiser-src/common/canvasTheme';
import type { InitialDataSource } from './session';
import { findTopic, parseSharedInitial, Topic } from './topics';
import { SessionContext, useCreateSession, usePlaybackShortcuts } from './useVisualiser';
import { initialWasmLoadState, wasmLoadReducer } from './wasmLoadState';
import styles from './VisualiserProvider.module.css';

interface VisualiserProviderProps {
  topic: Topic;
  canvasTheme: Partial<CanvasTheme>;
  getInitialData?: InitialDataSource;
  children: ReactNode;
}

const SessionProvider = ({
  topic,
  canvasTheme,
  getInitialData,
  children,
}: VisualiserProviderProps) => {
  const { data } = useParams();
  const session = useCreateSession(
    topic,
    canvasTheme,
    parseSharedInitial(topic.slug, data),
    getInitialData
  );
  usePlaybackShortcuts(session);
  return <SessionContext value={session}>{children}</SessionContext>;
};

export const VisualiserProvider = (props: VisualiserProviderProps) => {
  const { topic } = props;
  const [load, dispatch] = useReducer(wasmLoadReducer, undefined, () =>
    initialWasmLoadState(Boolean(topic.requiresWasm), isChallengesLoaded())
  );

  useEffect(() => {
    if (load.status !== 'loading') return undefined;
    const { attempt } = load;
    let cancelled = false;
    loadChallenges().then(
      () => {
        if (!cancelled) dispatch({ type: 'loaded', attempt });
      },
      () => {
        if (!cancelled) dispatch({ type: 'failed', attempt });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [load]);

  switch (load.status) {
    case 'loading':
      return (
        <div className={styles.notice} role="status">
          <span className={styles.spinner} aria-hidden="true" />
          <p className={styles.message}>{`Loading ${topic.noun}…`}</p>
        </div>
      );
    case 'error':
      return (
        <div className={styles.notice} role="alert">
          <p className={styles.message}>{`Couldn’t load the ${topic.noun} visualiser.`}</p>
          <button
            type="button"
            className={styles.retry}
            onClick={() => dispatch({ type: 'retry' })}
          >
            Retry
          </button>
        </div>
      );
    case 'ready':
      return <SessionProvider {...props} />;
    default:
      return load satisfies never;
  }
};

interface TopicRouteProps {
  children: (topic: Topic) => ReactNode;
}

export const TopicRoute = ({ children }: TopicRouteProps) => {
  const { topic: slug } = useParams();
  const topic = findTopic(slug);
  if (!topic) return <Navigate to="/" replace />;
  return <>{children(topic)}</>;
};
