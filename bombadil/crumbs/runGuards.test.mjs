// runGuards.ts: the Speed menu's watch and what it must show, and whether
// /crumbs was left because the player asked (3a.3). Every state and event pair
// is written out by hand; inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, expectCall, expectSame, show } from './crumbsTestKit.mjs';

const { NORMAL, STAYING, exitTransition, speedDifference, speedTransition, thrownOffBy } = await import('./runGuards.ts');

const [normal, opening, open, fast] = ['normal', 'opening', 'open', 'fast'].map((status) => ({ status }));
const [staying, asked] = ['staying', 'asked'].map((status) => ({ status }));

describe('speedTransition', () => {
  // [state, event, next state, or null for the same object]
  const table = [
    [normal, 'arrived', null], [opening, 'arrived', normal], [open, 'arrived', normal], [fast, 'arrived', normal],
    [normal, 'clickedMenu', opening], [opening, 'clickedMenu', null], [open, 'clickedMenu', normal], [fast, 'clickedMenu', null],
    [normal, 'clickedFastest', null], [opening, 'clickedFastest', null], [open, 'clickedFastest', fast], [fast, 'clickedFastest', null],
    [normal, 'seenOpen', null], [opening, 'seenOpen', open], [open, 'seenOpen', null], [fast, 'seenOpen', null],
  ];
  for (const [state, type, next] of table) {
    it(`${state.status}, ${type}: ${next === null ? 'the same' : next.status}`, () => {
      if (next === null) expectSame('speedTransition', speedTransition, [{ ...state }, { type }], `${type} changes nothing while ${state.status}`);
      else expectCall('speedTransition', speedTransition, [{ ...state }, { type }], next, `${type} while ${state.status}`);
    });
  }
  it('starts at normal', () => assert.deepEqual(NORMAL, normal));
});

describe('speedDifference', () => {
  const seen = (label, isOpen, fastest) => ({ label, open: isOpen, fastest });
  const right = [[normal, seen('1×', false, false)], [open, seen('1×', true, true)], [fast, seen('5×', false, false)]];
  const wrong = [
    [normal, seen('5×', false, false), 'the speed is 5× though nobody chose it'],
    [normal, seen('1×', true, true), 'the list is open though nobody opened it'],
    [opening, seen('1×', false, false), 'the list did not open'],
    [open, seen('1×', false, false), 'the list closed by itself'],
    [open, seen('1×', true, false), '5× cannot be clicked'],
    [open, seen('5×', true, true), 'the speed is 5× before it was chosen'],
    [fast, seen('1×', false, false), 'choosing 5× did nothing'],
    [fast, seen('5×', true, true), 'the list stayed open'],
    ...[normal, opening, open, fast].map((state) => [state, null, 'there is no menu']),
  ];
  for (const [state, page] of right) {
    it(`${state.status}: null for the right menu`, () => {
      expectCall('speedDifference', speedDifference, [state, page], null, 'the menu is right');
    });
  }
  for (const [state, page, why] of wrong) {
    it(`${state.status}: a difference when ${why}`, () => {
      const got = speedDifference(deepFreeze(state), deepFreeze(page));
      assert.equal(typeof got, 'string', `speedDifference should say something when ${why}, not ${show(got)}`);
    });
  }
});

describe('leaving /crumbs', () => {
  const game = { type: 'game', control: 'Skip' };
  const wayOut = { type: 'wayOut' };
  const other = { type: 'other' };
  it('a way out is asked for, and stays asked for while nothing else is clicked', () => {
    expectCall('exitTransition', exitTransition, [staying, wayOut], asked, 'a way out was taken');
    expectSame('exitTransition', exitTransition, [{ ...asked }, wayOut], 'it was asked for already');
    expectSame('exitTransition', exitTransition, [{ ...asked }, other], 'waiting takes nothing back');
    expectSame('exitTransition', exitTransition, [{ ...staying }, other], 'waiting asks for nothing');
  });
  it('a click in the game takes it back', () => {
    expectCall('exitTransition', exitTransition, [asked, game], staying, 'the player plays on');
    expectSame('exitTransition', exitTransition, [{ ...staying }, game], 'nothing was asked for');
    assert.deepEqual(STAYING, staying);
  });
  it('leaving is wrong unless asked for', () => {
    for (const action of [game, wayOut, other]) expectCall('thrownOffBy', thrownOffBy, [asked, action], null, 'the player asked to leave');
    assert.match(thrownOffBy(staying, game) ?? '', /Skip/, 'it should name the control that was clicked');
    assert.equal(typeof thrownOffBy(staying, other), 'string', 'the page was left by itself');
  });
});
