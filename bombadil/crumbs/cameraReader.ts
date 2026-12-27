// Reads /crumbs for the drawing keys spec (3a.7c, and 3a.7d on top of it):
// the keys reader of 3a.7a (keyReader.ts: the run watch, the focus and the
// help) with one camera watch per drawing (cameraWatch.ts). Each state the
// key pressed acts first, with the focus watch and the views of the state
// before (cameraKeys.ts); then Run, a swap or an arrival puts both drawings
// back to following; then each watch sees the view the page shows
// (cameraPage.ts). Within 1s of each cameraMove (a key on a drawing, a dead
// camera key, Run, a swap, an arrival) the views are as the watches say and
// each picture is where its style says; a following drawing at rest
// (whenever no try runs) is fitted (cameraFit.ts), and one while a try runs
// is inside its stage, within 1s of each move of the cameras or the run; a
// camera seen right since the last cameraMove never goes wrong without one
// (heldMoved). The trace's words: those of the keys reader, and
// cameraWords.ts'. It registers no extractor (cameraExtractor.ts and
// headerKeyReader.ts's cell do).
import type { State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { fitDifference, outsideDifference } from './cameraFit.ts';
import { cameraKeyEffectOf, cameraKeyOf, drawingOf, wouldShow } from './cameraKeys.ts';
import { readCameras, type SeenCamera } from './cameraPage.ts';
import { cameraDifference, cameraTransition, FOLLOWING, sameView, viewText, viewToLeave, type CameraWatch, type View } from './cameraWatch.ts';
import { deadNameOf, placeOf, timeOf } from './cameraWords.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { keyCodeOf } from './focusReader.ts';
import { AWAY, type FocusWatch } from './focusWatch.ts';
import { createKeyReader, type KeyModel, type KeyReaderHooks } from './keyReader.ts';
import { drawingsBefore } from './swapChecks.ts';

export type CameraModel = Omit<KeyModel, 'waitFor'> & {
  cameras: CameraWatch[];
  /** The views the page shows, in order; null for a drawing with none. */
  views: (View | null)[];
  /** The first drawing whose view differs from its watch, in words; null while none does. */
  cameraDifference: string | null;
  /** Changes with every key on a drawing, dead camera key, Run, swap and arrival; null while away. */
  cameraMove: string | null;
  /** A picture not where its style says; null while each is (a following drawing during a run aside). */
  glideDifference: string | null;
  /** A following drawing not fitted at rest, or out of its stage while a try runs; null otherwise. */
  fitDifference: string | null;
  /** A camera seen right since the last cameraMove that went wrong without one; else null. */
  heldMoved: string | null;
  /** Whether each drawing is away from where the client last placed it, so a wrong refit of it would show. */
  away: boolean[];
  /** Whether a drawing the client fitted rests on the page, so a wrong move of it would show. */
  resting: boolean;
  /** When both drawings were last put back to following (Date.now()); null while away. */
  refittedAt: number | null;
  waitFor: KeyModel['waitFor'] | 'camera';
};

/** The generator waits for the cameras at most this long: 1s over their properties. */
const MATCH_WAIT_MS = 2000;
/** How far off a drawing fitted at a run's end may be, of the stage's size (B56). */
const LOOSE_AFTER = 0.01;
/** A step may show in a drawing's place up to this many states before the caption says it. */
const STEP_STATES = 2;

/** What the next state needs of this one. */
type Before = { views: (View | null)[]; sizes: ({ width: number; height: number } | null)[]; caption: string | null; status: string; values: string; tries: number; resting: boolean };
const NO_BEFORE: Before = { views: [], sizes: [], caption: null, status: 'away', values: '', tries: 0, resting: false };

const drawingCount = (stops: readonly string[]): number => stops.filter((stop) => drawingOf(stop) !== null).length;
const isMoved = (watch: CameraWatch | undefined): boolean => watch?.status === 'moved';

/** A reader of the keys model with the drawings' cameras against the page; `hooks` go to the keys reader (keyReader.ts). */
export function createCameraReader(hooks: KeyReaderHooks = {}): (state: State) => CameraModel {
  const readKeys = createKeyReader(hooks);
  let focus: FocusWatch = AWAY;
  let cameras: CameraWatch[] = [];
  let arrival: string | null = null;
  let before: Before = NO_BEFORE;
  let moves = 0;
  let keys = 0;
  let refittedAt: number | null = null;
  /** The last key on a drawing: the caption before it, and how many states ago it was. */
  let lastKey: { caption: string | null; states: number } | null = null;
  /** Whether each camera was seen right since the last cameraMove (`metFor`). */
  let met: boolean[] = [];
  /** Where the client last placed each drawing, while it followed. */
  let placed: (View | null)[] = [];
  /** The view each drawing must leave since a refit; null once it did (viewToLeave). */
  let toLeave: (View | null)[] = [];
  let metFor: string | null = null;
  let checks: { match: Check; glide: Check; fit: Check } = { match: NO_CHECK, glide: NO_CHECK, fit: NO_CHECK };

  return (state: State): CameraModel => {
    const now = Date.now();
    const code = keyCodeOf(state.lastAction);
    const effect = code === null ? null : cameraKeyEffectOf(code, focus);
    const focusBefore = focus;
    const model = readKeys(state);
    const { watch } = model;
    const seen: SeenCamera[] = model.path === CRUMBS_PATH ? readCameras(state.document, state.window) : [];
    const did = [...model.did];
    const inGame = watch.status === 'ready' || watch.status === 'running' || watch.status === 'over';
    const caption = model.seen?.caption ?? null;
    const values = inGame ? JSON.stringify(watch.board.values) : '';
    const tries = inGame ? watch.tries.length : 0;
    const ended = before.status === 'running' && tries > before.tries;
    const wasMoved = cameras.map(isMoved);
    /** The view a refit now would take drawing i away from; null when it might well stay. */
    const leaves = (i: number): View | null => (i < cameras.length ? viewToLeave(cameras[i], placed.at(i) ?? null) : null);
    const someAway = (): boolean => cameras.some((_, i) => leaves(i) !== null);
    const count = drawingCount(model.stops);
    const refit = (): void => {
      toLeave = Array.from({ length: count }, (_, i) => leaves(i));
      cameras = Array.from({ length: count }, () => FOLLOWING);
      moves += 1;
      refittedAt = now;
    };

    /** The key on a drawing, and whether it was one that did something (`0` on a drawing in its place does nothing). */
    let keyed: { drawing: number; tells: boolean } | null = null;
    if (model.arrival !== arrival) {
      // A new page places its drawings anew: nothing of the page before counts.
      cameras = [];
      placed = [];
      if (model.arrival !== null) refit();
    } else if (effect !== null) {
      moves += 1;
      keys += 1;
      const { drawing, key } = effect;
      if (drawing !== null && key !== null) {
        const was = cameras.at(drawing) ?? FOLLOWING;
        const shown = before.views.at(drawing) ?? (was.status === 'following' ? null : was.view);
        const size = before.sizes.at(drawing) ?? null;
        const leave = leaves(drawing);
        // A drawing not placed yet takes no key.
        const after = shown === null || size === null ? was : cameraTransition(was, { type: 'keyed', key, shown, size, playing: before.status === 'running' });
        lastKey = { caption: before.caption, states: -1 };
        // `0` takes a moved drawing away from where the keys left it, too.
        if (key === 'fit') toLeave[drawing] = leave;
        cameras = cameras.map((camera, i) => (i === drawing ? after : camera));
        if (shown !== null && size !== null) keyed = { drawing, tells: key !== 'fit' || leave !== null };
        if (keyed !== null && key === 'fit' && leave !== null) did.push('refit:key');
        if (keyed !== null && (key === 'zoomIn' || key === 'zoomOut') && was.status === 'moved' && after === was) did.push(key === 'zoomIn' ? 'limit:in' : 'limit:out');
      } else if (code !== null && effect.words.includes('deadDrawing')) {
        // Only on a drawing away from its place would a key that fits it show.
        const name = deadNameOf(code);
        const on = focusBefore.status === 'on' ? drawingOf(focusBefore.stop) : null;
        if (name !== null && on !== null && leaves(on) !== null) did.push(`deadDrawing:${name}`);
      } else if (code !== null) {
        const key = cameraKeyOf(code);
        const place = focusBefore.status === 'on' ? placeOf(focusBefore.stop) : null;
        if (key !== null && wouldShow(key, someAway(), before.resting)) did.push(`deadCamera:${key}`, ...(place === null ? [] : [`deadAt:${place}`]));
      }
    }
    // Run or a swap puts both back to following, after the key.
    const ran = before.status === 'ready' && watch.status === 'running';
    const swapped = before.status === 'ready' && watch.status === 'ready' && values !== before.values;
    if (model.arrival === arrival && (ran || swapped)) {
      if (someAway()) did.push(ran ? 'refit:run' : 'refit:swap');
      if (ran && leaves(1) !== null) did.push('refit:second');
      refit();
    }
    // A later place counts for a key only when the caption, or the end, says within two states that the run went on.
    lastKey = lastKey && { ...lastKey, states: lastKey.states + 1 };
    const stepped = lastKey !== null && lastKey.states <= STEP_STATES && (caption !== lastKey.caption || watch.status !== 'running');
    const guesses = cameras;
    cameras = Array.from({ length: count }, (_, i) => cameraTransition(cameras.at(i) ?? FOLLOWING, { type: 'seen', view: seen.at(i)?.view ?? null, stepped }));
    const viewAt = (i: number): View | null => seen.at(i)?.view ?? null;
    const loose = watch.status === 'ready' && watch.stages === 'before' ? 0 : LOOSE_AFTER;
    /** Whether drawing i is fitted where it stands: a tree that grew may fit right where a pan left it. */
    const fittedThere = (at: SeenCamera | undefined): boolean => at !== undefined && at.view !== null && fitDifference(at.box, at.stage, at.view.scale, loose) === null;
    // A refit takes a moved drawing away from where the keys left it, also while a run plays.
    toLeave = cameras.map((camera, i) => {
      const [leave, view] = [toLeave.at(i) ?? null, viewAt(i)];
      return leave !== null && camera.status === 'following' && (view === null || sameView(view, leave)) && !fittedThere(seen.at(i)) ? leave : null;
    });
    placed = cameras.map((camera, i) => (camera.status === 'following' ? viewAt(i) : placed.at(i) ?? null));
    arrival = model.arrival;
    focus = model.focus;

    const cameraMove = arrival && `${arrival}:${moves}`;
    // A tree draws nothing before a run: the client leaves it unplaced, with no view.
    const blank = cameras.map((_, i) => watch.status === 'ready' && watch.stages === 'before' && drawingsBefore(watch.board.reply, watch.board.values).at(i)?.labels.length === 0);
    const differences = cameras.map((camera, i) => {
      const view = viewAt(i);
      if (!inGame || model.seen === null || (blank[i] && camera.status === 'following' && view === null)) return null;
      if (toLeave[i] !== null && view !== null) return `The drawing should be placed by the client again, but it still shows ${viewText(view)}, where the keys left it`;
      return cameraDifference(camera, view);
    });
    const atRest = watch.status === 'ready' || watch.status === 'over';
    if (keyed !== null && effect?.key) {
      const { drawing, tells } = keyed;
      const stage = count === 2 ? 'two' : 'one';
      const time = before.status === watch.status ? timeOf(watch.status) : null;
      // Not while guessed, nor when the view was taken from the page: that checks nothing.
      const [guess, now] = [guesses.at(drawing), cameras.at(drawing)];
      const taken = guess?.status === 'guessed' && now?.status === 'moved' && now.view !== guess.view;
      if (tells && now?.status !== 'guessed' && !taken) did.push(...(drawing === 1 ? ['second'] : []), `cam:${effect.key}:${stage}`, ...(time === null ? [] : [`cam:${effect.key}:${time}`]));
      // In a run the other one's place is the client's, so a wrong move of it would not show.
      const statuses = cameras.map((camera) => camera.status).sort().join();
      if (atRest && statuses === 'following,moved') did.push('other');
    }
    const heldNow = cameras.map((camera, i) => wasMoved[i] && isMoved(camera) && differences[i] === null);
    if (heldNow.some(Boolean) && watch.status === 'running' && caption !== before.caption && caption !== null) did.push('held:step');
    if (heldNow.some(Boolean) && ended) did.push('held:end');

    // A camera seen right since the last cameraMove must stay right until the next.
    if (cameraMove !== metFor || met.length !== count) met = cameras.map(() => false);
    metFor = cameraMove;
    const held = differences.findIndex((difference, i) => difference !== null && met[i]);
    met = met.map((was, i) => was || differences[i] === null);

    const glideAt = seen.findIndex((camera, i) => !camera.glided && (cameras.at(i)?.status !== 'following' || atRest));
    const fits = cameras.map((camera, i) => {
      const at = seen.at(i);
      if (!inGame || camera.status !== 'following' || at === undefined || blank[i]) return null;
      if (!atRest) return outsideDifference(at.box, at.stage);
      return at.view === null ? 'The drawing has no view in its style' : fitDifference(at.box, at.stage, at.view.scale, loose);
    });
    const resting = atRest && cameras.some((camera, i) => camera.status === 'following' && viewAt(i) !== null);
    const fitAt = fits.findIndex((difference) => difference !== null);
    const firstAt = differences.findIndex((difference) => difference !== null);
    const result = {
      cameraDifference: firstAt < 0 ? null : `drawing:${firstAt}: ${differences[firstAt]}`,
      glideDifference: glideAt < 0 ? null : `drawing:${glideAt}: the picture is not yet where its style says (${seen[glideAt].view === null ? 'none' : viewText(seen[glideAt].view)})`,
      fitDifference: fitAt < 0 ? null : `drawing:${fitAt}: ${fits[fitAt]}`,
      heldMoved: held < 0 ? null : `drawing:${held}: ${differences[held]}, though it was right since the last key, Run, swap or arrival`,
    };
    const was = checks;
    checks = {
      match: checkTransition(checks.match, checkEvent(cameraMove, result.cameraDifference !== null, now)),
      glide: checkTransition(checks.glide, checkEvent(cameraMove, result.glideDifference !== null, now)),
      fit: checkTransition(checks.fit, checkEvent(cameraMove && `${cameraMove}:${model.move}`, result.fitDifference !== null, now)),
    };
    did.push(...checkWords('camera', was.match, checks.match), ...checkWords('glide', was.glide, checks.glide), ...checkWords('fit', was.fit, checks.fit));
    const waiting = Object.values(checks).some((check) => check.status === 'open' && now - check.since < MATCH_WAIT_MS);
    before = {
      views: seen.map((camera) => camera.view),
      sizes: seen.map((camera) => ({ width: camera.stage.width, height: camera.stage.height })),
      caption,
      status: watch.status,
      values,
      tries,
      resting,
    };
    return {
      ...model,
      // A key on a drawing, or a camera key anywhere, is something going on too.
      activity: model.activity === null ? null : `${model.activity}:${keys}`,
      cameras,
      views: seen.map((camera) => camera.view),
      cameraMove,
      ...result,
      away: cameras.map((_, i) => leaves(i) !== null),
      resting,
      refittedAt: arrival === null ? null : refittedAt,
      waitFor: model.waitFor ?? (waiting ? 'camera' : null),
      did,
    };
  };
}
