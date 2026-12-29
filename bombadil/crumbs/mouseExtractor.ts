// Bombadil extractor for the drawing mouse spec (3a.7e): wraps 3a.3's
// createRunReader with per-drawing CameraWatch tracking for mouse drags, wheel
// zooms, plain clicks, dead drags/wheels, stuck data-dragging attributes and
// natural 5× run completions with a drawing moved. A wheel turn on a drawing
// must be kept from the page (wheelNote.ts), and a drag on one must select no
// text. A plain click during a run earns its word only when that drawing, left
// alone, is fitted anew at the run's end: a click that stopped it following
// would show; one before the first run, where it must stand still, earns
// another.
import { extract, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { fitDifference, outsideDifference, type Rect } from './cameraFit.ts';
import { coveredRects, readCameras, type SeenCamera } from './cameraPage.ts';
import { cameraDifference, cameraTransition, FOLLOWING, sameView, viewText, viewToLeave, wheelShows, type CameraWatch, type View } from './cameraWatch.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { textSelected } from '../shared/textSelection.ts';
import { DRAWINGS } from './keyPage.ts';
import { mouseActionOf } from './mouseEvents.ts';
import { NO_RESIZE, NO_WHEEL_SCROLL, cameraMetStep, phoneSizeOf, resizeTransition, wheelScrollTransition, wheelScrollWaiting, type ResizeWatch, type WheelScrollWatch } from './mousePhone.ts';
import { moveWords } from './mouseWords.ts';
import type { PageScroll } from './reach.ts';
import { createRunReader, type RunModel } from './runReader.ts';
import { drawingsBefore } from './swapChecks.ts';
import { createWheelNote } from './wheelNote.ts';

export type MouseModel = Omit<RunModel, 'waitFor'> & {
  cameras: CameraWatch[];
  views: (View | null)[];
  stages: Rect[];
  covered: Rect[];
  viewport: { width: number; height: number };
  drawingTargets: (ClickTarget | null)[];
  cameraDifference: string | null;
  cameraMove: string | null;
  glideDifference: string | null;
  fitDifference: string | null;
  heldMoved: string | null;
  stuckDragging: string | null;
  /** A wheel turn on a drawing the client did not keep from the page; else null. */
  wheelLeaked: string | null;
  /** Some text is selected, as a drag may leave it: the generator drops it first (3a.6: Linux drags the text on the next press). */
  selected: boolean;
  /** A drag on a drawing selected text where none was (B60). */
  panSelected: boolean;
  away: boolean[];
  resting: boolean;
  refittedAt: number | null;
  waitFor: RunModel['waitFor'] | 'camera';
};

const MATCH_WAIT_MS = 2000;
const LOOSE_AFTER = 0.01;
const STEP_STATES = 2;

type Before = {
  views: (View | null)[]; stages: Rect[]; covered: Rect[]; caption: string | null;
  status: string; values: string; tries: number; resting: boolean; scroll: PageScroll; selected: boolean;
};

const NO_BEFORE: Before = { views: [], stages: [], covered: [], caption: null, status: 'away', values: '', tries: 0, resting: false, scroll: { y: 0, max: 0, height: 800 }, selected: false };
const isMoved = (watch: CameraWatch | undefined): boolean => watch?.status === 'moved';

function createMouseReader(): (state: State) => MouseModel {
  const [readRun, readWheel] = [createRunReader(), createWheelNote()];
  let cameras: CameraWatch[] = [];
  let arrival: string | null = null;
  let before: Before = NO_BEFORE;
  let [moves, mouseActs] = [0, 0];
  let refittedAt: number | null = null;
  let skippedThisRun = false;
  let lastMove: { caption: string | null; states: number } | null = null;
  let met: boolean[] = [];
  let placed: (View | null)[] = [];
  let toLeave: (View | null)[] = [];
  let metFor: string | null = null;
  let checks: { match: Check; glide: Check; fit: Check } = { match: NO_CHECK, glide: NO_CHECK, fit: NO_CHECK };
  /** Where each drawing stood when it was clicked during this run and left alone since; null when it was not. */
  let clicked: (View | null)[] = [];
  /** Whether the last action but Wait was one with the mouse on or off a drawing: none of them may leave the page. */
  let mouseLast = false;
  let wheelScroll: WheelScrollWatch = NO_WHEEL_SCROLL;
  let pendingResize: ResizeWatch = NO_RESIZE;

  return (state: State): MouseModel => {
    const now = Date.now();
    const { document: doc, window: win } = state;
    const action = mouseActionOf(state.lastAction, before.stages, before.covered);
    const model = readRun(state);
    const { watch } = model;
    const onCrumbs = model.path === CRUMBS_PATH;
    const wheelKept = readWheel(win);
    const seen: SeenCamera[] = onCrumbs ? readCameras(doc, win) : [];
    const drawingEls = onCrumbs ? Array.from(doc.querySelectorAll(DRAWINGS)) : [];
    const did = [...model.did];
    const inGame = watch.status === 'ready' || watch.status === 'running' || watch.status === 'over';
    const caption = model.seen?.caption ?? null;
    const values = inGame ? JSON.stringify(watch.board.values) : '';
    const tries = inGame ? watch.tries.length : 0;
    const ended = before.status === 'running' && tries > before.tries;
    if (did.includes('skip')) skippedThisRun = true;
    const wasMoved = cameras.map(isMoved);
    const leaves = (i: number): View | null => (i < cameras.length ? viewToLeave(cameras[i], placed.at(i) ?? null) : null);
    const someAway = (): boolean => cameras.some((_, i) => leaves(i) !== null);
    const count = seen.length;

    const refit = (): void => {
      toLeave = Array.from({ length: count }, (_, i) => leaves(i));
      cameras = Array.from({ length: count }, () => FOLLOWING);
      clicked = [];
      moves += 1;
      refittedAt = now;
    };

    const resized = state.lastAction !== null && typeof state.lastAction === 'object' && 'SetViewport' in state.lastAction ? state.lastAction.SetViewport : null;
    let movedByMouse: { drawing: number } | null = null;
    if (state.lastAction !== 'Wait') mouseLast = action !== null;
    const thrownOff = model.thrownOff ?? (mouseLast && !onCrumbs ? 'the mouse on a drawing, or beside it, left /crumbs' : null);
    if (wheelKept === true) did.push('wheel:kept');
    if (model.arrival !== arrival || resized !== null || (state.lastAction !== 'Wait' && action?.kind !== 'wheel')) {
      wheelScroll = wheelScrollTransition(wheelScroll, { type: 'reset' }).state;
    }

    if (model.arrival !== arrival) {
      cameras = [];
      placed = [];
      skippedThisRun = false;
      pendingResize = resizeTransition(pendingResize, { type: 'reset' }).state;
      if (model.arrival !== null) refit();
    } else if (resized !== null) {
      moves += 1;
      mouseActs += 1;
      refittedAt = now;
      const size = phoneSizeOf({ width: resized.width, height: resized.height });
      if (size !== null) pendingResize = resizeTransition(pendingResize, { type: 'started', size, cameras }).state;
    } else if (action !== null) {
      moves += 1;
      mouseActs += 1;
      switch (action.kind) {
        case 'drag':
        case 'wheel': {
          const { drawing } = action;
          const was = cameras.at(drawing) ?? FOLLOWING;
          const shown = before.views.at(drawing) ?? (was.status === 'following' ? null : was.view);
          if (shown === null) break;
          const playing = before.status === 'running';
          const after = cameraTransition(was, action.kind === 'drag'
            ? { type: 'dragged', dx: action.dx, dy: action.dy, shown, playing }
            : { type: 'wheeled', deltaY: action.deltaY, point: action.point, shown, playing });
          lastMove = { caption: before.caption, states: -1 };
          cameras = cameras.map((c, i) => (i === drawing ? after : c));
          movedByMouse = { drawing };
          clicked[drawing] = null;
          if (action.kind === 'wheel') {
            wheelScroll = wheelScrollTransition(wheelScroll, { type: 'wheeled', drawing, scrollY: before.scroll.y, deltaY: action.deltaY, scroll: before.scroll }).state;
            if (was.status === 'moved' && after === was) did.push(action.deltaY < 0 ? 'limit:in' : 'limit:out');
          }
          break;
        }
        case 'clickDrawing': {
          const [was, view] = [cameras.at(action.drawing), before.views.at(action.drawing) ?? null];
          if (was?.status !== 'following' || view === null) break;
          if (before.status === 'running') clicked[action.drawing] = view;
          // Before the first run the fit is checked to the pixel, so a click that moves it shows.
          else if (watch.status === 'ready' && watch.stages === 'before') did.push('click:standsStill');
          break;
        }
        case 'deadDrag':
          if (someAway() || before.resting) did.push('deadDrag');
          break;
        case 'deadWheel':
          if ((someAway() || before.resting) && before.views.some((view) => wheelShows(view, action.deltaY))) did.push('deadWheel');
          break;
        default:
          action satisfies never;
      }
    }

    const ran = before.status === 'ready' && watch.status === 'running';
    const swapped = before.status === 'ready' && watch.status === 'ready' && values !== before.values;
    if (model.arrival === arrival && (ran || swapped)) {
      if (ran) skippedThisRun = false;
      if (someAway()) did.push(ran ? 'refit:run' : 'refit:swap');
      if (ran && leaves(1) !== null) did.push('refit:second');
      pendingResize = resizeTransition(pendingResize, { type: 'reset' }).state;
      refit();
    }

    lastMove = lastMove && { ...lastMove, states: lastMove.states + 1 };
    const stepped = lastMove !== null && lastMove.states <= STEP_STATES && (caption !== lastMove.caption || watch.status !== 'running');
    const guesses = cameras;
    const effectiveCount = pendingResize.status === 'resizing' ? Math.max(count, pendingResize.expectedCount) : count;
    cameras = Array.from({ length: effectiveCount }, (_, i) =>
      cameraTransition(cameras.at(i) ?? FOLLOWING, { type: 'seen', view: seen.at(i)?.view ?? null, stepped }),
    );
    const viewAt = (i: number): View | null => seen.at(i)?.view ?? null;
    const loose = watch.status === 'ready' && watch.stages === 'before' ? 0 : LOOSE_AFTER;
    const fittedThere = (at: SeenCamera | undefined): boolean =>
      at !== undefined && at.view !== null && fitDifference(at.box, at.stage, at.view.scale, loose) === null;
    toLeave = cameras.map((camera, i) => {
      const [leave, view] = [toLeave.at(i) ?? null, viewAt(i)];
      return leave !== null && camera.status === 'following' && (view === null || sameView(view, leave)) && !fittedThere(seen.at(i)) ? leave : null;
    });
    placed = cameras.map((camera, i) => (camera.status === 'following' ? viewAt(i) : placed.at(i) ?? null));
    arrival = model.arrival;

    const cameraMove = arrival && `${arrival}:${moves}`;
    const blank = cameras.map((_, i) => watch.status === 'ready' && watch.stages === 'before' && drawingsBefore(watch.board.reply, watch.board.values).at(i)?.labels.length === 0);
    const observed = inGame && model.seen !== null;
    const differences = cameras.map((camera, i) => {
      const view = viewAt(i);
      if (!observed || (blank[i] && camera.status === 'following' && view === null)) return null;
      if (toLeave[i] !== null && view !== null) return `The drawing should be placed by the client again, but it still shows ${viewText(view)}, where the mouse left it`;
      return cameraDifference(camera, view);
    });
    const atRest = watch.status === 'ready' || watch.status === 'over';
    if (movedByMouse !== null && (action?.kind === 'drag' || action?.kind === 'wheel')) {
      const [guess, cur] = [guesses.at(movedByMouse.drawing), cameras.at(movedByMouse.drawing)];
      const taken = guess?.status === 'guessed' && cur?.status === 'moved' && cur.view !== guess.view;
      if (cur?.status !== 'guessed' && !taken) {
        did.push(...moveWords(action, cameras, before.stages, before.status === watch.status, watch.status, atRest));
      }
    }

    const heldNow = cameras.map((camera, i) => observed && wasMoved[i] && isMoved(camera) && differences[i] === null);
    if (heldNow.some(Boolean) && watch.status === 'running' && caption !== before.caption && caption !== null) did.push('held:step');
    if (heldNow.some(Boolean) && ended) {
      did.push(skippedThisRun ? 'held:skip' : count === 2 ? 'held:natural:two' : 'held:natural:one');
    }
    if (ended) skippedThisRun = false;

    if (cameraMove !== metFor || met.length !== effectiveCount) met = cameras.map(() => false);
    metFor = cameraMove;
    const metNext = cameraMetStep(met, differences, observed);
    const held = metNext.held;
    met = metNext.met;

    const glideAt = seen.findIndex((camera, i) => !camera.glided && (cameras.at(i)?.status !== 'following' || atRest));
    const fits = cameras.map((camera, i) => {
      const at = seen.at(i);
      if (!inGame || camera.status !== 'following' || at === undefined || blank[i]) return null;
      if (!atRest) return outsideDifference(at.box, at.stage);
      return at.view === null ? 'The drawing has no view in its style' : fitDifference(at.box, at.stage, at.view.scale, loose);
    });
    clicked = clicked.map((view, i) => {
      const at = viewAt(i);
      if (view === null || !atRest || cameras.at(i)?.status !== 'following' || at === null || fits[i] !== null || sameView(at, view)) return view;
      did.push('click:stillFollows');
      return null;
    });
    const ws = wheelScrollTransition(wheelScroll, { type: 'seen', scrollY: model.scroll.y });
    wheelScroll = ws.state;
    if (ws.word !== null) did.push(ws.word);
    const wheelLeaked = (wheelKept === false ? 'a wheel turn on a drawing was not kept from the page, which would scroll where it has room' : null) ?? ws.leaked;
    const stuckAt = drawingEls.findIndex((el) => el.hasAttribute('data-dragging'));
    const resting = atRest && cameras.some((camera, i) => camera.status === 'following' && viewAt(i) !== null);
    const viewport = { width: win.innerWidth, height: win.innerHeight };
    const firstAt = differences.findIndex((d) => d !== null);
    const fitAt = fits.findIndex((d) => d !== null);
    const rs = resizeTransition(pendingResize, { type: 'seen', viewport, inGame, observed, count, cameras, blank, cameraOk: firstAt < 0, fitOk: fitAt < 0, glideOk: glideAt < 0 });
    pendingResize = rs.state;
    did.push(...rs.words);
    const result = {
      cameraDifference: firstAt < 0 ? null : `drawing:${firstAt}: ${differences[firstAt]}`,
      glideDifference: glideAt < 0 ? null : `drawing:${glideAt}: the picture is not yet where its style says (${seen[glideAt].view === null ? 'none' : viewText(seen[glideAt].view)})`,
      fitDifference: fitAt < 0 ? null : `drawing:${fitAt}: ${fits[fitAt]}`,
      heldMoved: held < 0 ? null : `drawing:${held}: ${differences[held]}, though it was right since the last mouse move, Run, swap or arrival`,
      stuckDragging: stuckAt < 0 ? null : `drawing:${stuckAt}: data-dragging stayed set after the pointer was released`,
      wheelLeaked,
    };
    const was = checks;
    checks = {
      match: checkTransition(checks.match, checkEvent(cameraMove, result.cameraDifference !== null, now)),
      glide: checkTransition(checks.glide, checkEvent(cameraMove, result.glideDifference !== null, now)),
      fit: checkTransition(checks.fit, checkEvent(cameraMove && `${cameraMove}:${model.move}`, result.fitDifference !== null, now)),
    };
    did.push(...checkWords('camera', was.match, checks.match), ...checkWords('glide', was.glide, checks.glide), ...checkWords('fit', was.fit, checks.fit));
    const waiting =
      Object.values(checks).some((check) => check.status === 'open' && now - check.since < MATCH_WAIT_MS) ||
      wheelScrollWaiting(wheelScroll, model.phone) ||
      (pendingResize.status === 'resizing' && refittedAt !== null && now - refittedAt < MATCH_WAIT_MS);
    const stages = seen.map((c) => c.stage);
    const covered = coveredRects(doc, model.clicks.speed?.open === true);
    const selected = textSelected(win);
    const panSelected = action?.kind === 'drag' && !before.selected && selected;
    before = { views: seen.map((c) => c.view), stages, covered, caption, status: watch.status, values, tries, resting, scroll: model.scroll, selected };
    return {
      ...model, thrownOff, selected, panSelected,
      activity: model.activity === null ? null : `${model.activity}:${mouseActs}`,
      cameras, views: seen.map((c) => c.view), stages, covered, viewport,
      drawingTargets: drawingEls.map((el) => clickTarget(doc, win, el)),
      cameraMove, ...result, away: cameras.map((_, i) => leaves(i) !== null),
      resting, refittedAt: arrival === null ? null : refittedAt,
      waitFor: model.waitFor ?? (waiting ? 'camera' : null), did,
    };
  };
}

export const mouseCell = extract(createMouseReader());
