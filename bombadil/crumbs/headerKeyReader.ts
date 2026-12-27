// Bombadil extraction for the header keys spec (3a.7d): in one cell, the
// camera reader of 3a.7c (cameraReader.ts: the run watch, the focus, the help
// and the drawings' cameras), the header reader of 3a.6 (headerReader.ts: the
// theme and About), Share with the clipboard's stand-in (shareReader.ts) and
// where a way out by key must lead (leaveWatch.ts). Each state the key
// pressed acts by the focus, the stops and the watches of the state before
// (headerKeys.ts): a toggle by key counts as a click, an About event goes to
// its watch, Enter or Space on Share shares, and a way out tells the run
// reader that the player asked to leave. The days finished live here: kept
// when a game ends, forgotten on startOver, and given to the run reader (a
// dated crumb comes back over) and to Share's check. The trace's words: those
// of the readers and of headerKeys.ts, `themeMoved:<time>`, `left:...`,
// `leaveAt:<way>:<moment>` and `came:<fresh|over>`. A key on Share earns its
// word only where a Share shows.
import { extract, type State } from '@antithesishq/bombadil/browser';
import { customActionOf } from '../shared/actionOf.ts';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { AWAY } from './aboutWatch.ts';
import { createCameraReader, type CameraModel } from './cameraReader.ts';
import { timeOf } from './cameraWords.ts';
import { START_OVER } from './crumbsCustom.ts';
import { finishDay, type Days } from './endDays.ts';
import { keyCodeOf } from './focusReader.ts';
import { createHeaderReader, type HeaderKey, type HeaderModel } from './headerReader.ts';
import { headerKeyEffectOf, type HeaderKeyEffect } from './headerKeys.ts';
import { deadWord, leaveAtWord, leaveMomentOf } from './headerKeyWords.ts';
import { STAYING, leaveDifference, leaveTransition, leaveWord, type LeaveEvent, type LeaveWatch, type Place } from './leaveWatch.ts';
import { createShareReader, type SharePart } from './shareReader.ts';
import { shareShows } from './shareWatch.ts';

export type HeaderKeyModel = Omit<CameraModel, 'waitFor'> & SharePart & {
  /** The theme and About against their watches. */
  header: HeaderModel;
  leaveDifference: string | null;
  /** Changes with every way out pressed by key and every arrival; null before either. leavesMatch is about it. */
  leaveMove: string | null;
  waitFor: CameraModel['waitFor'] | HeaderModel['waitFor'] | 'share' | 'leave';
};

/** The generator waits for Share or a way out at most this long: 1s over their properties. */
const MATCH_WAIT_MS = 2000;

/** The words of the keys on Share: earned only where a Share shows, as a wrong one would not be seen elsewhere. */
const SHARE_KEYS: readonly string[] = ['key:share:enter', 'key:share:space', deadWord('share', 'escape'), deadWord('share', 'arrow')];

/** Where the page is: its path, and history.state.idx. */
function placeOf(state: State): Place {
  const idx = (state.window.history.state as { idx?: unknown } | null)?.idx;
  return { path: state.window.location.pathname, idx: typeof idx === 'number' ? idx : null };
}

/** Whether some drawing was moved away from where the client placed it, so a refit would show, and shown right in this model. */
function someMovedRight(model: CameraModel | null): boolean {
  if (model === null) return false;
  return model.cameras.some((camera, i) => camera.status === 'moved' && model.away.at(i) === true && !(model.cameraDifference ?? '').startsWith(`drawing:${i}:`));
}

function createHeaderKeyReader(): (state: State) => HeaderKeyModel {
  let days: Days = {};
  /** The days as the page last read them: when its crumb was shown, and when a game ended. */
  let known: Days = {};
  /** This state's key, as headerKeys.ts tells it; the readers' hooks read it. */
  let effect: HeaderKeyEffect | null = null;
  const readCamera = createCameraReader({ finishedOf: (reply) => days[reply] ?? null, leaves: () => (effect?.leave ?? null) !== null });
  const readHeader = createHeaderReader((): HeaderKey | null => effect && { toggled: effect.toggled, about: effect.about });
  const readShare = createShareReader();
  let before: { camera: CameraModel | null; header: HeaderModel | null; share: SharePart | null; place: Place | null } = { camera: null, header: null, share: null, place: null };
  let origin: number | null = null;
  let leave: LeaveWatch = STAYING;
  let check: Check = NO_CHECK;
  let counts = { presses: 0, leaveMoves: 0 };
  let arrival: string | null = null;
  /** A way out by key was pressed and nothing started over since: the next crumb shown says how the game came back. */
  let wentOut = false;

  return (state: State): HeaderKeyModel => {
    const now = Date.now();
    const docOrigin = Math.round(state.window.performance.timeOrigin);
    const newDoc = docOrigin !== origin;
    origin = docOrigin;
    const code = keyCodeOf(state.lastAction);
    const camBefore = before.camera;
    const aboutBefore = before.header?.about ?? AWAY;
    effect = code === null || camBefore === null || newDoc ? null : headerKeyEffectOf(code, camBefore.focus, camBefore.stops, aboutBefore);
    const startedOver = customActionOf(state.lastAction)?.name === START_OVER;
    if (startedOver) {
      days = {};
      wentOut = false;
    }

    const camera = readCamera(state);
    const header = readHeader(state);
    const did = [...camera.did, ...header.did];
    const { watch } = camera;
    if (effect !== null) {
      counts = { ...counts, presses: counts.presses + 1 };
      const shows = before.share !== null && shareShows(before.share.share, before.share.clipboard?.mode ?? null);
      did.push(...effect.words.filter((word) => shows || !SHARE_KEYS.includes(word)));
    }
    // The page reads the days when its crumb is shown, and again when a game ends.
    const shown = camera.did.some((word) => word.startsWith('reply:'));
    if (shown) known = days;
    if (watch.status === 'over' && camera.did.includes('over')) {
      days = finishDay(days, watch.board.reply, { values: watch.board.values, tries: watch.tries });
      known = days;
    }
    if (shown && wentOut && (watch.status === 'ready' || watch.status === 'over')) {
      did.push(watch.status === 'over' ? 'came:over' : 'came:fresh');
      wentOut = false;
    }
    const switched = effect?.toggled === true && before.header !== null && header.themeMove !== before.header.themeMove;
    if (switched && someMovedRight(camBefore)) {
      const time = timeOf(camBefore?.watch.status ?? 'away');
      if (time !== null) did.push(`themeMoved:${time}`);
    }

    const shared = readShare(state, camera, known, effect?.share === true);
    did.push(...shared.did, ...shared.checkDid);

    // Where a way out by key must lead.
    const place = placeOf(state);
    const leaveEvents: LeaveEvent[] = [];
    const way = effect?.leave ?? null;
    if (newDoc || (state.lastAction !== 'Wait' && way === null)) leaveEvents.push({ type: 'moved' });
    if (way !== null && before.place !== null) {
      leaveEvents.push({ type: 'pressed', by: way, from: before.place });
      counts = { ...counts, leaveMoves: counts.leaveMoves + 1 };
      wentOut = true;
      const moment = leaveMomentOf(camBefore?.watch.status ?? 'away');
      if (moment !== null) did.push(leaveAtWord(way, moment));
    }
    leaveEvents.push({ type: 'seen', at: place });
    for (const event of leaveEvents) {
      const was = leave;
      leave = leaveTransition(leave, event);
      if (event.type === 'seen' && was.status === 'leaving' && leave.status === 'staying') did.push(leaveWord(was));
    }
    if (camera.arrival !== arrival && camera.arrival !== null) counts = { ...counts, leaveMoves: counts.leaveMoves + 1 };
    arrival = camera.arrival;
    const leaveMove = counts.leaveMoves === 0 ? null : `${docOrigin}:${counts.leaveMoves}`;
    const leaveWrong = leaveDifference(leave, place);
    const was = check;
    check = checkTransition(check, checkEvent(leaveMove, leaveWrong !== null, now));
    did.push(...checkWords('leave', was, check));

    const model: CameraModel = { ...camera, did };
    before = { camera: model, header, share: shared.part, place };
    const waiting = (since: number | null): boolean => since !== null && now - since < MATCH_WAIT_MS;
    const waitFor = camera.waitFor ?? header.waitFor
      ?? (waiting(shared.openSince) ? 'share' : waiting(check.status === 'open' ? check.since : null) ? 'leave' : null);
    return {
      ...camera,
      ...shared.part,
      header,
      leaveDifference: leaveWrong,
      leaveMove,
      // Every press on the header or Share, and every stand-in, is something going on too.
      activity: camera.activity === null ? null : `${camera.activity}:${counts.presses}:${shared.moves}`,
      waitFor,
      did,
    };
  };
}

/** The drawings' cameras, the header, Share and the ways out against the page, and what the generator may do. */
export const headerKeyCell = extract(createHeaderKeyReader());
