// Guided Bombadil actions for the header spec (3a.6). It plays the game as
// the playback spec does (playActions.ts, playStep) and now and then turns
// aside to the header (headerPlan.ts): a click on the theme toggle, two at
// once, a click on About, or the pointer brought to rest on About by a drag
// from an empty place (pressed there, released on it), those the run still
// owes in the moment of the game weighing most. That drag selects the text it
// crosses, which is dropped in the next state: on Linux the next press there
// would drag the text and bring no pointer to About. A theme click where the
// stages may rest is held until they have rested 300ms, so the switch is
// compared (recolour.ts). While asking for the next crumb (after startOver)
// it now and then leaves by Go back, and on / may switch the theme before
// coming back. With a slot picked and before a run, moments that last a
// state or two, it waits up to 3s while they owe an aside. An open About is
// left open: the next press closes it. While
// the header's checks are open it only waits; it never turns aside while the
// Speed list is open.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { pickWeighted, tally } from './crumbsChoice.ts';
import { dropSelection } from '../shared/textSelection.ts';
import { click } from './crumbsNav.ts';
import { CRUMBS_PATH, HOME_PATH } from './crumbsPage.ts';
import { headerCell, type HeaderModel } from './headerExtractor.ts';
import { LEFT_AND_BACK, NO_ASIDE, THEME_HOME, asideDue, asideOptions, asideTransition, holdsForRest, type Aside, type AsideEvent, type AsideState, type Moment } from './headerPlan.ts';
import { FREE_HEADER, headerReachTransition, headerScrollDocY, hoverOrigin, shouldScrollDownBeforeLeave, type HeaderReach, type HeaderWant } from './headerReach.ts';
import type { Stages } from './playbackWatch.ts';
import { playStep, type AsideContext } from './playActions.ts';
import { playCell, type PlayModel } from './playExtractor.ts';
import { wheelTo } from './reachActions.ts';

/** How often each word of the header's trace (headerExtractor.ts, did) came up in this run. */
const { add, times } = tally();
let asides: AsideState = NO_ASIDE;
let headerGoal: HeaderReach = FREE_HEADER;
const step = (event: AsideEvent): void => {
  asides = asideTransition(asides, event);
};
/** The arrival or visit to / whose leaving, or theme switch, was decided already. */
let decided: string | null = null;

/** The rare moment the game waits in, and since when; it waits there at most LINGER_MS. */
let lingering: { key: string; since: number } | null = null;
const LINGER_MS = 3000;

/** The chance to leave by Go back while asking for a crumb, and to switch the theme on / then: higher while never done. */
const LEAVE = { owed: 0.6, done: 0.25 };
const HOME_SWITCH = { owed: 0.7, done: 0.3 };

/** Whether some aside is still owed in a moment. */
const owesIn = (moment: Moment, stages: Stages, drawn: boolean): boolean => asideOptions(times, moment, stages, drawn).some(([weight, aside]) => aside !== null && weight > 1);

/** A click on the toggle, or null when it cannot be clicked. */
const toggle = (header: HeaderModel): ActionTemplate | null => (header.spots.toggle?.target ? click(header.spots.toggle.target) : null);

/** The pointer brought to rest on About without a press there, or null when it cannot be clicked. */
function hover(header: HeaderModel, view: PlayModel): ActionTemplate | null {
  const about = header.spots.about;
  if (!about?.target) return null;
  const { x, y } = about.target.point;
  return { MouseDrag: { from: hoverOrigin(view), to: { x: Math.round(x), y: Math.round(y) }, steps: 3, delayMillis: 10 } };
}

/** The spot a header action needs on screen. */
const spotFor = (header: HeaderModel, what: HeaderWant) =>
  what === 'goBack' ? header.spots.goBack : what === 'about' || what === 'hover' ? header.spots.about : header.spots.toggle;

/** Scrolls to a header control on a phone before using it, remembering the pending action until it is on screen. */
function scrollOrTake(header: HeaderModel, view: PlayModel, what: HeaderWant, where: string, act: () => ActionTemplate[] | null): ActionTemplate[] | null {
  const docY = headerScrollDocY(spotFor(header, what), view);
  if (docY !== null) {
    headerGoal = headerReachTransition(headerGoal, { type: 'wanted', what, where });
    return [wheelTo(view, docY)];
  }
  headerGoal = headerReachTransition(headerGoal, { type: 'dropped' });
  return act();
}

/** Executes a game-moment aside once its header control is on screen. */
function takeAside(header: HeaderModel, view: PlayModel, chosen: Aside, moment: Moment, now: number): ActionTemplate[] | null {
  switch (chosen) {
    case 'theme':
    case 'themeTwice': {
      const action = toggle(header);
      if (action === null) return null;
      if (holdsForRest(moment) && !header.restful) {
        step({ type: 'held', aside: chosen, now });
        return ['Wait'];
      }
      step({ type: 'took', aside: chosen, now });
      return [action];
    }
    case 'about': {
      const target = header.spots.about?.target;
      if (!target) return null;
      step({ type: 'took', aside: chosen, now });
      return [click(target)];
    }
    case 'hover': {
      const action = hover(header, view);
      if (action === null) return null;
      step({ type: 'took', aside: chosen, now });
      return [action];
    }
    default:
      return chosen satisfies never;
  }
}

/** Leaving by Go back now and then while asking for a crumb, and a theme switch on / on the way. */
function whileAsking(ctx: AsideContext, header: HeaderModel, where: string): ActionTemplate[] | null {
  const key = `${header.path}:${ctx.view.arrival ?? 'away'}`;
  if (decided === key) return null;
  if (header.path === CRUMBS_PATH) {
    if (shouldScrollDownBeforeLeave(ctx.view, times('scrolled:goBack') === 0, Math.random())) {
      return [wheelTo(ctx.view, ctx.view.scroll.max + ctx.view.scroll.height / 2)];
    }
    decided = key;
    const goBack = ctx.view.targets.goBack;
    const chance = times(LEFT_AND_BACK) === 0 || (ctx.view.phone && times('scrolled:goBack') === 0) ? LEAVE.owed : LEAVE.done;
    if (goBack === null || Math.random() >= chance) return null;
    return scrollOrTake(header, ctx.view, 'goBack', where, () => (header.spots.goBack?.target ? [click(header.spots.goBack.target)] : [click(goBack)]));
  }
  decided = key;
  const action = header.path === HOME_PATH ? toggle(header) : null;
  const chance = times(THEME_HOME) === 0 ? HOME_SWITCH.owed : HOME_SWITCH.done;
  if (action === null || Math.random() >= chance) return null;
  return scrollOrTake(header, ctx.view, 'homeTheme', where, () => {
    const t = toggle(header);
    return t === null ? null : [t];
  });
}

/** The theme click held for the stages to rest: taken once they have, given up past its time. */
function held(header: HeaderModel, view: PlayModel, now: number): ActionTemplate[] | null {
  if (asides.status !== 'holding') return null;
  const docY = headerScrollDocY(header.spots.toggle, view);
  if (docY !== null) return [wheelTo(view, docY)];
  const action = toggle(header);
  if (action === null || now > asides.until || header.moment === null) {
    step({ type: 'broke', now });
    return null;
  }
  if (!header.restful) return ['Wait'];
  step({ type: 'took', aside: asides.aside, now });
  return [action];
}

/** Completes a pending header action once scrolling has brought its control onto screen. */
function pendingGoal(ctx: AsideContext, header: HeaderModel, where: string, now: number): ActionTemplate[] | null {
  if (headerGoal.status !== 'want') return null;
  const { what } = headerGoal;
  if (what === 'goBack') {
    if (header.path !== CRUMBS_PATH || !ctx.asking) {
      headerGoal = headerReachTransition(headerGoal, { type: 'dropped' });
      return null;
    }
    return scrollOrTake(header, ctx.view, what, where, () => (header.spots.goBack?.target ? [click(header.spots.goBack.target)] : null));
  }
  if (what === 'homeTheme') {
    if (header.path !== HOME_PATH) {
      headerGoal = headerReachTransition(headerGoal, { type: 'dropped' });
      return null;
    }
    return scrollOrTake(header, ctx.view, what, where, () => {
      const t = toggle(header);
      return t === null ? null : [t];
    });
  }
  if (ctx.view.choice.status !== 'closed' || header.path !== CRUMBS_PATH || header.moment === null) {
    headerGoal = headerReachTransition(headerGoal, { type: 'dropped' });
    return null;
  }
  const moment = header.moment;
  return scrollOrTake(header, ctx.view, what, where, () => takeAside(header, ctx.view, what, moment, now));
}

/** The header's aside for this state, or null to go on with the game. */
function aside(ctx: AsideContext): ActionTemplate[] | null {
  const header = headerCell.current;
  const now = Date.now();
  const where = `${header.path}:${ctx.view.arrival ?? 'away'}`;
  headerGoal = headerReachTransition(headerGoal, { type: 'at', where });
  // The second of two clicks comes in the very next state, before the first is checked.
  if (asides.status === 'second') {
    const docY = headerScrollDocY(header.spots.toggle, ctx.view);
    if (docY !== null) return [wheelTo(ctx.view, docY)];
    const action = toggle(header);
    step(action === null ? { type: 'broke', now } : { type: 'tookSecond', now });
    return action === null ? null : [action];
  }
  if (header.selected) return [dropSelection()];
  if (header.waitFor !== null) return ['Wait'];
  const continued = pendingGoal(ctx, header, where, now);
  if (continued !== null) return continued;
  if (ctx.asking) return whileAsking(ctx, header, where);
  if (ctx.view.choice.status !== 'closed' || header.path !== CRUMBS_PATH) return null;
  const holding = held(header, ctx.view, now);
  if (holding !== null) return holding;
  const { moment, stages, drawn } = header;
  if (moment === null || stages === null) return null;
  // A slot picked and the board before a run last a state or two: none is taken just before them while they owe one,
  // and the game waits in them a while, so more than one can come.
  if (ctx.next === 'swap' && moment !== 'picked' && (owesIn('picked', stages, drawn) || owesIn('before', stages, drawn))) return null;
  const rare = (moment === 'picked' || moment === 'before') && owesIn(moment, stages, drawn);
  const lingerKey = `${ctx.view.move ?? ''}:${moment}`;
  if (lingering?.key !== lingerKey) lingering = { key: lingerKey, since: now };
  const wait = rare && now - lingering.since < LINGER_MS ? ['Wait' as const] : null;
  if (!asideDue(asides, now)) return wait;
  const chosen = pickWeighted(asideOptions(times, moment, stages, drawn));
  if (chosen === null) return wait;
  return scrollOrTake(header, ctx.view, chosen, where, () => takeAside(header, ctx.view, chosen, moment, now));
}

/** The header spec's action generator. */
export const headerActions: ActionGenerator<ActionTemplate> = actions(() => {
  add(headerCell.current.did);
  return playStep(playCell.current, aside);
});
