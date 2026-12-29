import { useEffect, useState } from 'react';
import { Crumb, parseCrumb } from './crumb';

const CRUMB_URL = '/api/crumbs';

type CrumbState =
  | { status: 'loading' }
  | { status: 'unreachable' }
  | { status: 'unavailable' }
  | { status: 'error' }
  | { status: 'ready'; crumb: Crumb };

/** What a failed response means: no crumb for today yet, a gateway or server outage, or another error. */
const failedStatus = (status: number): CrumbState => {
  if (status === 404) return { status: 'unavailable' };
  if (status === 502 || status === 503 || status === 504) return { status: 'unreachable' };
  return { status: 'error' };
};

/** Today's crumb from the server, and `retry` to ask again after a failure. */
export const useCrumb = (): { state: CrumbState; retry: () => void } => {
  const [state, setState] = useState<CrumbState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const settle = (next: CrumbState) => {
      if (!controller.signal.aborted) setState(next);
    };
    fetch(CRUMB_URL, { signal: controller.signal })
      .then(
        async (response) => {
          if (!response.ok) {
            settle(failedStatus(response.status));
            return;
          }
          try {
            settle({ status: 'ready', crumb: parseCrumb(await response.json()) });
          } catch (error) {
            // Left before the body came: reading it was aborted.
            if (controller.signal.aborted) return;
            console.error(error);
            settle({ status: 'error' });
          }
        },
        (error) => {
          if (controller.signal.aborted) return;
          console.error(error);
          settle({ status: 'unreachable' });
        }
      )
      .catch(() => {});
    return () => controller.abort();
  }, [attempt]);

  const retry = () => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  };

  return { state, retry };
};
