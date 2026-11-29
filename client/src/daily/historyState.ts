import type { Challenge } from './challenge';
import {
  type DailyHistory,
  loadHistory,
  sameTries,
  type SavedTry,
  savedTriesForChallenge,
} from './history';
import type { ExternalSync } from './useSavedTries';

type HistoryState = {
  history: DailyHistory;
  persisted: SavedTry[];
  externalSync: ExternalSync;
};

type HistoryAction =
  | { type: 'storage-changed'; history: DailyHistory; tries: SavedTry[] }
  | { type: 'recorded'; tries: SavedTry[] }
  | { type: 'shown'; history: DailyHistory; tries: SavedTry[] }
  | { type: 'ack-external-sync' };

const refreshPendingSync = (externalSync: ExternalSync, tries: SavedTry[]): ExternalSync =>
  externalSync.status === 'pending' ? { status: 'pending', tries } : externalSync;

export const initHistoryState = (challenge: Challenge): HistoryState => {
  const history = loadHistory();
  return {
    history,
    persisted: savedTriesForChallenge(history, challenge),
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
