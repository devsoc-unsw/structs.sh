// Guided Bombadil actions for Checkpoint 3c.2: thin adapter over the pure
// discriminated-union `persistDriver.ts` state machine, wrapping phone clicks
// with `reaching`.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { chooseReply } from './crumbsCustom.ts';
import { click } from './crumbsNav.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import {
  corruptStorageValue,
  QUICKSORT_DATE,
  QUICKSORT_GOAL,
  QUICKSORT_NUMBER,
  savedHistoryJson,
  yesterdayCompletedEntry,
} from './persistChecks.ts';
import {
  broadcastOtherTabResult,
  broadcastOtherTabRun,
  failStorageWrites,
  seedPersistStorage,
  syncOtherTabStorage,
} from './persistCustom.ts';
import { beforeArrival, driverStep, initialDriverState, type DriverCommand, type DriverState } from './persistDriver.ts';
import { persistCell, type PersistModel } from './persistExtractor.ts';
import { reaching } from './reachActions.ts';

const at = (target: ClickTarget | null | undefined): ActionTemplate[] => (target ? [click(target)] : ['Wait']);

let driver: DriverState = initialDriverState();

function translate(view: PersistModel, cmd: DriverCommand): ActionTemplate[] {
  switch (cmd.type) {
    case 'wait':
      return ['Wait'];
    case 'reload':
      return ['Reload'];
    case 'seedYesterday': {
      const rawHistory = savedHistoryJson([yesterdayCompletedEntry()]);
      return [seedPersistStorage(JSON.stringify({ reply: 'quicksort', rawHistory, streakDays: 1 }))];
    }
    case 'seedFresh':
      return [seedPersistStorage(JSON.stringify({ reply: 'quicksort', rawHistory: null, streakDays: 0 }))];
    case 'seedCorrupt': {
      const rawHistory = corruptStorageValue(cmd.cycle);
      return [seedPersistStorage(JSON.stringify({ reply: 'quicksort', rawHistory, streakDays: 0 }))];
    }
    case 'loadReply':
      return [seedPersistStorage(JSON.stringify({ reply: cmd.reply, rawHistory: null, streakDays: 0 }))];
    case 'clickSlot':
      return at(view.spots.slots.at(cmd.index));
    case 'clickRun':
      return at(view.spots.run);
    case 'clickSkip':
      return at(view.spots.skip);
    case 'syncStorage': {
      const rawHistory = savedHistoryJson([
        {
          date: QUICKSORT_DATE,
          number: QUICKSORT_NUMBER,
          template: 'quicksort-most-comparisons',
          goal: QUICKSORT_GOAL,
          tries: cmd.tries,
        },
      ]);
      const tries = cmd.tries.map((t) => ({ kind: 'solved' as const, score: t.score, goal: t.score >= QUICKSORT_GOAL }));
      const lastArr = cmd.tries.at(-1)?.arrangement ?? [];
      return [syncOtherTabStorage(JSON.stringify({ rawHistory, tries, savedTries: cmd.tries, values: [...lastArr] }))];
    }
    case 'broadcastRun':
      return [
        broadcastOtherTabRun(
          JSON.stringify({ key: cmd.key, arrangement: [...cmd.arrangement], score: cmd.score, goal: cmd.goal }),
        ),
      ];
    case 'broadcastResult':
      return [
        broadcastOtherTabResult(
          JSON.stringify({ key: cmd.key, arrangement: [...cmd.arrangement], score: cmd.score }),
        ),
      ];
    case 'failWrites':
      return [failStorageWrites()];
    case 'chooseQuicksort':
      return [chooseReply('quicksort')];
    case 'clickTryAgain':
      return at(view.spots.tryAgain);
    default:
      return cmd satisfies never;
  }
}

function nextAction(view: PersistModel): ActionTemplate[] {
  if (view.path !== CRUMBS_PATH) return ['Back'];
  const { state, command } = driverStep(
    driver,
    {
      arrival: view.arrival,
      loading: view.loading,
      status: view.status,
      pickedSlot: view.pickedSlot,
      storageMatched: view.storageDifference === null,
      hasSlot: (i) => view.spots.slots.at(i) != null,
      hasRun: view.spots.run !== null,
      hasSkip: view.spots.skip !== null,
      hasTryAgain: view.spots.tryAgain !== null,
    },
    Date.now(),
  );
  driver = state;
  return translate(view, command);
}

export const persistActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = persistCell.current;
  if (view.waitFor !== null && !beforeArrival(driver, view.arrival)) return ['Wait'];
  return view.phone ? reaching(view, () => nextAction(view)) : nextAction(view);
});
