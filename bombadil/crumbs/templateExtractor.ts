// Bombadil extractor for Checkpoint 3b (six array and tree Crumbs templates):
// wraps createPlayReader with keyboard-swap KeyHooks + focusReader, reads full
// sorting/tree SVG geometry, TargetTree, dual-stage headers and ended ScoreCard,
// and checks bar heights, exact BST/AVL structure, live readout rules, forward
// monotonicity, dual-stage synchronization, and ScoreCard totals across tries.
import { extract, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { isFadeStuck, watchFade, type FadeWatch } from '../visualiser/fadeChecks.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { endDifference } from './endChecks.ts';
import { readEnd } from './endPage.ts';
import { createFocusReader, keyCodeOf, type FocusPart } from './focusReader.ts';
import { createPlayReader, type PlayModel } from './playReader.ts';
import type { RunEvent } from './runWatch.ts';
import {
  sortingStageDifference,
  targetTreeDifference,
  treeStageDifference,
  type DrawPhase,
  type SeenStageDrawing,
  type StageFade,
} from './templateDrawChecks.ts';
import { readStageDrawings, readStageHeaders, readTargetTree } from './templatePage.ts';
import {
  NO_LIVE_READOUTS,
  dualSyncDifference,
  monotonicReadoutTransition,
  templateReadoutsDifference,
  type LiveReadoutWatch,
} from './templateReadoutChecks.ts';

export type TemplateModel = Omit<PlayModel, 'waitFor'> &
  FocusPart & {
    drawingDifference: string | null;
    targetTreeDifference: string | null;
    templateReadoutDifference: string | null;
    readoutRegressed: string | null;
    dualSyncDifference: string | null;
    endDifference: string | null;
    waitFor: PlayModel['waitFor'] | 'focus' | 'help' | 'template';
  };

const FIXED_OR_MARGIN = new Set(['Out-of-order pairs', 'Increasing run', 'Target passes', 'Margin']);
const MAX_WAIT_MS = 2000;

function phaseOf(play: PlayModel): DrawPhase {
  const { watch, playback } = play;
  if (watch.status === 'running') return 'running';
  if (watch.status === 'ready' && watch.stages === 'before') return 'before';
  if (playback.status === 'idle') return 'before';
  if (playback.status === 'paused' || playback.status === 'playing' || playback.status === 'landing') return 'running';
  return 'complete';
}

function createTemplateReader(): (state: State) => TemplateModel {
  let pending: RunEvent[] = [];
  const readPlay = createPlayReader({ events: () => pending });
  const focusReader = createFocusReader();
  let liveWatch: LiveReadoutWatch = NO_LIVE_READOUTS;
  let drawCheck: Check = NO_CHECK;
  let readoutCheck: Check = NO_CHECK;
  let dualCheck: Check = NO_CHECK;
  let endCheck: Check = NO_CHECK;
  let fadeWatches = new Map<string, FadeWatch>();
  let lastArrival: string | null = null;
  let runSeq = 0;

  return (state: State): TemplateModel => {
    const now = Date.now();
    const { document: doc, window: win } = state;
    const code = keyCodeOf(state.lastAction);
    const effect = code === null ? null : focusReader.effectOf(code);
    pending = effect?.run ? [effect.run] : [];
    const play = readPlay(state);
    pending = [];
    const focus = focusReader.read(state, play, effect);
    const did = [...play.did, ...focus.did];

    if (play.did.includes('run')) runSeq += 1;
    if (effect !== null && focus.did.some((w) => w.startsWith('swap:') || w.startsWith('move:'))) {
      did.push('swap:key');
    } else if (effect === null && play.did.includes('swap')) {
      did.push('swap:click');
    }

    const { watch, seen } = play;
    const inGame = play.path === CRUMBS_PATH && seen !== null && (watch.status === 'ready' || watch.status === 'running' || watch.status === 'over');
    let drawingDifference: string | null = null;
    let targetDifference: string | null = null;
    let templateReadoutDifference: string | null = null;
    let readoutRegressed: string | null = null;
    let dualDifference: string | null = null;
    let endDiff: string | null = null;
    let drawSettling = false;

    if (play.arrival !== lastArrival) {
      fadeWatches = new Map();
      lastArrival = play.arrival;
    }

    if (inGame) {
      const { reply, values } = watch.board;
      const phase = phaseOf(play);
      const rawDrawings = readStageDrawings(doc, win, reply);
      const drawings: SeenStageDrawing[] = rawDrawings.map((raw) => {
        const nextWatch = watchFade(fadeWatches.get(raw.id) ?? { status: 'still' }, raw.fade, now);
        fadeWatches.set(raw.id, nextWatch);
        const fade: StageFade = isFadeStuck(nextWatch, now) ? 'stuck' : nextWatch.status === 'fading' ? 'fading' : 'still';
        return raw.kind === 'sort'
          ? { kind: 'sort', id: raw.id, snapshot: raw.snapshot, fade }
          : { kind: 'tree', id: raw.id, treeKind: raw.treeKind, snapshot: raw.snapshot, fade };
      });
      drawSettling = phase !== 'running' && drawings.some((d) => d.fade === 'fading');
      const headers = readStageHeaders(doc, win);
      const target = readTargetTree(doc, win);

      for (const stage of drawings) {
        const diff = stage.kind === 'sort'
          ? sortingStageDifference(stage, phase, values)
          : treeStageDifference(stage, phase, values);
        if (diff !== null) {
          drawingDifference = diff;
          break;
        }
      }
      targetDifference = targetTreeDifference(reply, target);
      if (reply === 'forced-order' && targetDifference === null) did.push('targetTree:matched');

      templateReadoutDifference = templateReadoutsDifference(reply, values, seen.readouts, headers, phase);
      const runKey = `${play.arrival ?? ''}:${runSeq}`;
      const playingForward = play.playback.status === 'playing' && state.lastAction === 'Wait';
      const liveNums = seen.readouts
        .filter((r) => !FIXED_OR_MARGIN.has(r.label) && /^\d+$/.test(r.value))
        .map((r) => Number(r.value));
      const mono = monotonicReadoutTransition(liveWatch, { type: 'sample', runKey, playingForward, values: liveNums });
      liveWatch = mono.state;
      readoutRegressed = mono.regressed;

      const slider = play.toolbar?.slider ?? null;
      dualDifference = dualSyncDifference(reply, values, drawings, seen.readouts, { status: play.playback.status, slider });
      if (play.stages === 'two' && dualDifference === null && slider !== null) {
        if (play.playback.status === 'paused' && slider === 0) did.push('dual:rewind');
        if ((play.playback.status === 'paused' || play.playback.status === 'playing') && slider >= 30 && slider < 100) {
          did.push('dual:mid');
        }
      }

      const endSeen = readEnd(doc, win, seen, null);
      endDiff = endDifference(watch, endSeen);
      if (watch.status === 'over' && endDiff === null) did.push(`over:${reply}`);
    } else {
      liveWatch = monotonicReadoutTransition(liveWatch, { type: 'reset' }).state;
    }

    const subj = play.toolbarMove ?? play.move;
    const was = { draw: drawCheck, readout: readoutCheck, dual: dualCheck, end: endCheck };
    drawCheck = checkTransition(drawCheck, checkEvent(subj, drawingDifference !== null || targetDifference !== null, now));
    readoutCheck = checkTransition(readoutCheck, checkEvent(subj, templateReadoutDifference !== null, now));
    dualCheck = checkTransition(dualCheck, checkEvent(subj, dualDifference !== null, now));
    endCheck = checkTransition(endCheck, checkEvent(play.move, endDiff !== null, now));
    did.push(
      ...checkWords('draw', was.draw, drawCheck),
      ...checkWords('tplReadout', was.readout, readoutCheck),
      ...checkWords('dual', was.dual, dualCheck),
      ...checkWords('end', was.end, endCheck),
    );
    const waiting = (c: Check) => c.status === 'open' && now - c.since < MAX_WAIT_MS;
    const tplWait = drawSettling || waiting(drawCheck) || waiting(readoutCheck) || waiting(dualCheck) || waiting(endCheck) ? 'template' : null;
    return {
      ...play,
      ...focus.part,
      activity: play.activity === null ? null : `${play.activity}:${focus.counts}`,
      drawingDifference,
      targetTreeDifference: targetDifference,
      templateReadoutDifference,
      readoutRegressed,
      dualSyncDifference: dualDifference,
      endDifference: endDiff,
      waitFor: play.waitFor ?? focus.waitFor ?? tplWait,
      did,
    };
  };
}

export const templateCell = extract(createTemplateReader());
