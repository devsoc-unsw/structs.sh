// Guided Bombadil actions for the toolbar keys spec (3a.7b): keys only, no
// Click and no MouseDrag, ever. Like playActions.ts it asks for the array
// crumbs, one-stage and two-stage ones in turn, unseen templates first,
// started over, and plays the three tries one segment at a time
// (toolKeyPlan.ts): before the first Run, once or twice a run, the idle
// toolbar and Speed; now and then a swap by keys (Enter, Right, Escape); Run
// by Enter or Space. While a try runs, in a replay and once over it laps round
// the page by Tab, stopping at the toolbar, the slider and Speed, and ends a
// try the way seen least (Skip, Skip to the end, the slider's End, or near the
// end then Next or Play until the end). The rules 3a.5 learnt hold: no
// toolbar or slider key while playing within 1.5s of the end, Next with one
// stage not below 0.75×, Previous not at the end of bubble (B52), a Previous
// that seemed to do nothing pressed again, the first Pause held 1.2s, the
// first replay rested 2s, a slow speed raised before playing to the end; after
// a digit it waits 1.5s. No key but Tab is pressed unless the page has the
// focus where the watches say; else it goes on to the next crumb. Share and
// the header are Tabbed across, never pressed. While a check is open or a
// control blocked (toolKeyExtractor.ts, waitFor) it only waits, but for a
// Speed list open too long, which it closes by Escape.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { ARRAY_REPLIES, chooseArrayReply, pickOne, pickWeighted, tally } from './crumbsChoice.ts';
import { startOver } from './crumbsCustom.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { tabsTo } from './keyPlan.ts';
import { leastStages } from './playMoves.ts';
import { endingOf, planTransition, sameSegment, segmentOf, thenOptions, type Plan, type PlanEvent } from './playPlan.ts';
import { stagesOf } from './playReader.ts';
import type { ButtonName } from './playbackWatch.ts';
import { toolKeyCell, type ToolKeyModel } from './toolKeyExtractor.ts';
import { DEAD_TOOL, buttonOptions, endingActs, idleOptions, owedKeys, segmentActs, slideOptions, thenActs, wayOptions, type Act, type Key } from './toolKeyPlan.ts';
import { DIGIT_MS, keyAtOf, nearEnd, speedOf, speedTurn, stopOf, swapActs } from './toolKeyVisits.ts';
import { TOOL_KEYS, digitKey, inMiddle } from './toolKeys.ts';

/** At most this many acts are looked through in one state before it waits. */
const MOST_ACTS = 12;
/** How long Next or Play may take to reach the end from near it before Skip to the end is used. */
const MOST_UNTIL_END_MS = 25000;
/** Keys on the slider while it plays at most, on the way to the end, for a PageDown seen to move back: on a very slow page none may be. */
const MOST_WHILE_PLAYING = 5;
const TAB: ActionTemplate = { PressKey: { code: TOOL_KEYS.tab } };
/** Moves or keys on a stop, fewer weighing more so a lap costs little; keys in the open Speed list. */
const VISIT: [number, number][] = [[3, 1], [3, 2], [2, 3], [2, 4]];
const LIST_KEYS: [number, number][] = [[2, 0], [3, 1], [3, 2], [1, 3]];
/** While one of these was never seen, every lap visits Speed. */
const SPEED_WORDS = ['open:enter', 'open:space', 'open:up', 'open:down', 'open:home', 'open:end', 'close:enter', 'close:space', 'close:escape', 'close:tab', 'newSpeed', 'litWrap', ...[1, 2, 3, 4, 5].map((digit) => `typed:${digit}`)];

/** While one of these was never seen, a visit presses 4 keys in the list. */
const LIT_WORDS = ['lit:up', 'lit:down', 'lit:pageUp', 'lit:pageDown', 'lit:home', 'lit:end', 'lit:typed', 'deadList:left', 'deadList:right'];

let plan: Plan<Act> = { status: 'asking', reply: chooseArrayReply(() => 0), from: null, startedOver: false };
const step = (event: PlanEvent<Act>): void => {
  plan = planTransition(plan, event);
};
/** How often each word of the trace (toolKeyExtractor.ts, did) came up in this run. */
const { add, times } = tally();
/** The crumbs whose game was played (not the one first loaded, say), as `reply:<name>`. */
const game = tally();
const played = game.times;
let pauseHeld = false;
let rested = false;
let idleVisits = 0;
let whilePlaying = 0;

const chance = (p: number): boolean => Math.random() < p;
const owedFirst = (a: string, b: string): 'enter' | 'space' => (times(a) === 0 ? 'enter' : times(b) === 0 ? 'space' : pickOne(['enter', 'space'] as const) ?? 'enter');
const codeOf = (key: Key): number => (key.startsWith('digit:') ? digitKey(Number(key.slice(6))) : TOOL_KEYS[key as keyof typeof TOOL_KEYS]);

/** Chooses the next crumb: with the number of stages played least, unseen templates first. */
function chooseNext(): void {
  step({ type: 'chose', reply: chooseArrayReply((reply) => played(`reply:${reply}`), leastStages(ARRAY_REPLIES, stagesOf, played)) });
}

/** A key on the focused stop, only when the page has the focus where the watches say; else on to the next crumb. */
function press(view: ToolKeyModel, key: Key): ActionTemplate[] {
  if (!view.focusSeen) {
    chooseNext();
    return ['Wait'];
  }
  return [{ PressKey: { code: codeOf(key) } }];
}

/** One key toward `name` on the toolbar, or Enter or Space on it; null when the toolbar's focus is not known. `pressed` is told once it was. */
function toButton(view: ToolKeyModel, name: ButtonName, pressed: () => void): ActionTemplate[] {
  const { tools } = view;
  if (tools.status !== 'inside') return ['Wait'];
  // On the way, now and then, a key that does nothing here and was never pressed yet.
  const dead = pickOne(owedKeys(times, 'deadTool', DEAD_TOOL));
  if (dead !== null && chance(0.3)) return press(view, dead);
  const way = pickWeighted(wayOptions(times, tools.stop, name));
  if (way !== null) return press(view, way);
  if (tools.named && (times('hideName') === 0 || chance(0.15))) return press(view, 'escape');
  pressed();
  // The run's first Pause is held, so a toolbar that moves by itself is seen.
  if (name === 'play' && view.playback.status === 'playing' && !pauseHeld && plan.status === 'game') {
    pauseHeld = true;
    step({ type: 'replaced', acts: [{ type: 'hold', ms: 1200 }, ...plan.acts.slice(0, 1)] });
  }
  return press(view, owedFirst('press:enter', 'press:space'));
}

/** One action for the act under way; null when it is done without one. */
function doAct(view: ToolKeyModel, act: Act): ActionTemplate[] | null {
  const now = Date.now();
  const { playback, watch } = view;
  const done = (): null => {
    step({ type: 'done' });
    return null;
  };
  const replace = (...acts: Act[]): null => {
    step({ type: 'replaced', acts });
    return null;
  };
  const busy = playback.status === 'landing' || nearEnd(view);
  switch (act.type) {
    case 'key':
      if (busy && (act.stop === 'slider' || act.stop === 'toolbar')) return ['Wait'];
      step({ type: 'done' });
      return press(view, act.key);
    case 'hold':
      if (plan.status === 'game' && plan.since === null) step({ type: 'began', at: now });
      return plan.status === 'game' && plan.since !== null && now - plan.since >= act.ms ? done() : ['Wait'];
    case 'idleTools': {
      if (act.left <= 0 || playback.status !== 'idle') return done();
      // The visit's last key does nothing: Enter or Space, while that is owed.
      const dead = act.left === 1 ? pickOne(owedKeys(times, 'deadTool', ['enter', 'space'])) : null;
      const key = dead ?? pickWeighted(idleOptions(times, view.tools.status === 'inside' && view.tools.named)) ?? 'right';
      step({ type: 'replaced', acts: [{ ...act, left: act.left - 1 }] });
      return press(view, key);
    }
    case 'tools': {
      if (act.left <= 0 || playback.status === 'idle') return done();
      const at = keyAtOf(view);
      if (busy || at === null) return ['Wait'];
      const options = buttonOptions(times, at);
      const target = act.target !== null && options.some(([, name]) => name === act.target) ? act.target : pickWeighted(options);
      if (target === null) return done();
      step({ type: 'replaced', acts: [{ ...act, target }] });
      return toButton(view, target, () => step({ type: 'replaced', acts: [{ ...act, left: act.left - 1, target: null }] }));
    }
    case 'slider': {
      const at = keyAtOf(view);
      if (act.left <= 0 || playback.status === 'idle') return done();
      if (busy || at === null) return ['Wait'];
      step({ type: 'replaced', acts: [{ ...act, left: act.left - 1 }] });
      return press(view, pickWeighted(slideOptions(times, at)) ?? 'enter');
    }
    case 'speed': {
      const turn = speedTurn(view.speedKeys, act.visit, times, pickWeighted);
      if (turn === null) return done();
      replace(...turn.acts);
      return press(view, turn.key);
    }
    case 'press':
      if (playback.status === 'idle' || (plan.status === 'game' && plan.segment?.kind === 'try' && watch.status !== 'running')) return done();
      return busy ? ['Wait'] : toButton(view, act.name, () => step({ type: 'done' }));
    case 'nearEnd':
      if (playback.status === 'complete' || watch.status !== 'running') return done();
      if (busy) return ['Wait'];
      // A visit to the slider mostly starts at an end; this way crosses the middle, so PageDown is owed here, paused and playing.
      if (inMiddle(view.toolbar?.slider ?? 0)) {
        if (playback.status === 'paused' && times('slide:pageDown:paused') === 0) return press(view, 'pageDown');
        // At a fast speed a key while it plays may end where one that did nothing (or jumped) would: slowed first.
        const key = (['pageDown', 'right'] as const).find((name) => times(`slide:${name}:playing`) === 0);
        if (playback.status === 'paused' && key !== undefined && whilePlaying < MOST_WHILE_PLAYING) {
          whilePlaying += 1;
          const slow: Act[] = speedOf(view) > 2 ? [{ type: 'key', stop: 'speed', key: 'digit:1' }, { type: 'hold', ms: DIGIT_MS }] : [];
          return replace(...slow, { type: 'setPlaying', playing: true }, { type: 'key', stop: 'slider', key }, act);
        }
      }
      return (view.toolbar?.slider ?? 100) < 87 ? press(view, 'pageUp') : done();
    case 'raise':
      if (speedOf(view) >= 1) return done();
      if (view.speedKeys.status === 'open') return press(view, 'escape');
      replace({ type: 'hold', ms: DIGIT_MS });
      return press(view, 'digit:1');
    case 'untilEnd':
      if (playback.status === 'complete' || watch.status !== 'running') return done();
      if (plan.status === 'game' && plan.since === null) step({ type: 'began', at: now });
      if (plan.status === 'game' && plan.since !== null && now - plan.since >= MOST_UNTIL_END_MS) return replace({ type: 'press', name: 'end' });
      if (busy || playback.status !== 'paused') return ['Wait'];
      return toButton(view, act.by === 'next' ? 'next' : 'play', () => undefined);
    case 'setPlaying':
      if (playback.status === 'idle' || (playback.status === 'playing') === act.playing || (playback.status === 'complete' && !act.playing)) return done();
      return busy ? ['Wait'] : toButton(view, 'play', () => undefined);
    case 'end': {
      const ending = endingOf(times, pickOne);
      // Skip to the end and the slider's End from where their words are owed: playing or paused.
      const control = ending === 'toolbarEnd' ? 'end' : 'slide';
      const owes = (from: string) => times(`${view.stages ?? 'one'}:${control}:${from}`) === 0;
      const playing = owes('playing') === owes('paused') ? (owes('playing') ? chance(0.5) : null) : owes('playing');
      return replace(...endingActs(ending, { slow: speedOf(view) < 1, playing, skipKey: owedFirst('skip:enter', 'skip:space') }));
    }
    case 'then':
      return replace(...thenActs(pickWeighted(thenOptions(watch.status === 'over', times)) ?? 'run', owedFirst('run:enter', 'run:space')));
    case 'swap':
      return replace(...swapActs(watch, owedFirst('pick:enter', 'pick:space'), pickOne));
    case 'nextCrumb':
      chooseNext();
      return ['Wait'];
    default:
      return act satisfies never;
  }
}

/** Keeps the plan in step with the page: a crumb shown, and the segment of the game it shows. */
function follow(view: ToolKeyModel): void {
  const { watch, arrival } = view;
  if (arrival === null || watch.status === 'away' || watch.status === 'loading') return;
  const asking = plan.status === 'asking';
  if (asking) step({ type: 'shown', arrival });
  if (asking && plan.status === 'game') game.add([`reply:${watch.board.reply}`]);
  if (plan.status !== 'game' || plan.arrival !== arrival) return;
  const segment = segmentOf(watch.status, watch.status === 'ready' ? watch.stages : null, watch.tries.length);
  if (sameSegment(plan.segment, segment) && plan.acts.length > 0) return;
  const rest = segment.kind === 'replay' && !rested;
  if (rest) rested = true;
  const idle = segment.kind === 'before' && segment.k === 0 && (idleVisits === 0 || (idleVisits === 1 && chance(0.4)));
  if (idle) idleVisits += 1;
  const visit = () => pickWeighted(VISIT) ?? 2;
  // A replay has time for more moves: those from the end are owed in it alone.
  const tools = segment.kind === 'replay' ? visit() + 2 : visit();
  const playSlider = times(`${view.stages ?? 'one'}:slide:playing`) === 0;
  const lap = { tools, slider: segment.kind === 'before' ? 0 : visit(), playSlider, speed: SPEED_WORDS.some((word) => times(word) === 0) || chance(0.5), listKeys: LIT_WORDS.some((word) => times(word) === 0) ? 4 : pickWeighted(LIST_KEYS) ?? 1 };
  // A swap by keys in a replay clears it, which plans anew before the swap's Escape: the number still picked is let go first.
  const held: Act[] = watch.status === 'ready' && watch.board.status === 'picked' ? [{ type: 'key', stop: `slot:${watch.board.slot}`, key: 'escape' }] : [];
  const acts = segmentActs(segment, { idle, swap: chance(0.25), rest, lap, idleKeys: visit() + 1, runKey: owedFirst('run:enter', 'run:space') });
  step({ type: 'planned', segment, acts: [...held, ...acts] });
}

/** One action for the game's acts: Tabs to the stop of the first, then the act. */
function play(view: ToolKeyModel): ActionTemplate[] {
  // Previous step that seems to have done nothing is used once more: now it must go to an earlier step.
  if (view.backAgain && view.tools.status === 'inside' && view.tools.stop === 'back') return press(view, 'enter');
  for (let i = 0; i < MOST_ACTS && plan.status === 'game'; i++) {
    const act = plan.acts.at(0);
    if (act === undefined) return ['Wait'];
    const stop = stopOf(act);
    const tabs = stop === null ? 0 : tabsTo(view.focus, stop, view.stops);
    if (tabs === null) step({ type: 'done' });
    else if (tabs > 0) return [TAB];
    else {
      const action = doAct(view, act);
      if (action !== null) return action;
    }
  }
  return ['Wait'];
}

/** The toolbar keys spec's action generator. */
export const toolKeyActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = toolKeyCell.current;
  add(view.did);
  follow(view);
  // The open Speed list covers the controls: kept open too long (a slow page), it is closed rather than waited for,
  // but only once it shows what it must, as Escape would end those checks.
  const covering = view.waitFor === 'controls' && view.speedKeys.status === 'open';
  if (covering && view.focusSeen && view.speedDifference === null && view.focusDifference === null) return press(view, 'escape');
  if (view.waitFor !== null) return ['Wait'];
  switch (plan.status) {
    case 'asking':
      if (!plan.startedOver) {
        step({ type: 'startedOver', from: view.arrival });
        return [startOver(plan.reply)];
      }
      return view.path === CRUMBS_PATH ? ['Reload'] : ['Back'];
    case 'game':
      if (view.path !== CRUMBS_PATH || view.arrival !== plan.arrival) {
        chooseNext();
        return ['Wait'];
      }
      return play(view);
    default:
      return plan satisfies never;
  }
});
