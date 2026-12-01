import type { Crumb } from './crumb';
import {
  type CrumbHistory,
  loadHistory,
  sameTries,
  type SavedTry,
  savedTriesForCrumb,
} from './history';
import type { ExternalSync } from './useSavedTries';

type HistoryState = {
  history: CrumbHistory;
  persisted: SavedTry[];
  externalSync: ExternalSync;
};

type HistoryAction =
  | { type: 'storage-changed'; history: CrumbHistory; tries: SavedTry[] }
  | { type: 'recorded'; tries: SavedTry[] }
  | { type: 'shown'; history: CrumbHistory; tries: SavedTry[] }
  | { type: 'ack-external-sync' };

const refreshPendingSync = (externalSync: ExternalSync, tries: SavedTry[]): ExternalSync =>
  externalSync.status === 'pending' ? { status: 'pending', tries } : externalSync;

export const initHistoryState = (crumb: Crumb): HistoryState => {
  const history = loadHistory();
  return {
    history,
    persisted: savedTriesForCrumb(history, crumb),
    externalSync: { status: 'idle' },
  };
};

export const historyReducer = (state: HistoryState, action: HistoryAction): HistoryState => {
  switch (action.type) {
    case 'storage-changed':
      if (sameTries(action.tries, state.persisted)) {
        return { ...state, history: action.history };
      }
      return {
        history: action.history,
        persisted: action.tries,
        externalSync: { status: 'pending', tries: action.tries },
      };
    case 'recorded':
      return {
        ...state,
        persisted: action.tries,
        externalSync: refreshPendingSync(state.externalSync, action.tries),
      };
    case 'shown':
      return {
        history: action.history,
        persisted: action.tries,
        externalSync: refreshPendingSync(state.externalSync, action.tries),
      };
    case 'ack-external-sync':
      return state.externalSync.status === 'idle'
        ? state
        : { ...state, externalSync: { status: 'idle' } };
    default:
      action satisfies never;
      return state;
  }
};
