// speedChoice.ts: the Speed menu with all eleven speeds (3a.5). The watch is
// closed, opening (the menu was clicked, its list not seen open yet) or open,
// each with the speed chosen; a new arrival is 1× again. It works as 3a.3's
// speed watch in runGuards.ts does: a click on the menu opens it or closes it,
// a speed is chosen only from the open list, and the list is seen open only
// after a click. The labels and every state and event pair are written out by
// hand; inputs are frozen, and an event that changes nothing must return the
// same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, expectCall, expectSame, show } from './crumbsTestKit.mjs';

const { SPEEDS, choiceDifference, choiceTransition } = await import('./speedChoice.ts');

const LABELS = ['0.25×', '0.5×', '0.75×', '1×', '1.25×', '1.5×', '1.75×', '2×', '3×', '4×', '5×'];
const closed = (speed) => ({ status: 'closed', speed });
const opening = (speed) => ({ status: 'opening', speed });
const open = (speed) => ({ status: 'open', speed });
const ARRIVED = { type: 'arrived' };
const CLICKED = { type: 'clickedMenu' };
const SEEN_OPEN = { type: 'seenOpen' };
const chose = (speed) => ({ type: 'chose', speed });

describe('SPEEDS', () => {
  it('are the eleven labels from 0.25× to 5×, in order', () => assert.deepEqual(SPEEDS, LABELS, 'the Speed list as the client shows it'));
});

describe('choiceTransition: every state and event', () => {
  // [state, event, next state, or null for the same object]
  const table = [
    [closed('1×'), ARRIVED, null],
    [closed('3×'), ARRIVED, closed('1×')],
    [opening('1×'), ARRIVED, closed('1×')],
    [opening('0.25×'), ARRIVED, closed('1×')],
    [open('1×'), ARRIVED, closed('1×')],
    [open('5×'), ARRIVED, closed('1×')],
    [closed('1×'), CLICKED, opening('1×')],
    [closed('0.75×'), CLICKED, opening('0.75×')],
    [opening('2×'), CLICKED, null],
    [open('2×'), CLICKED, closed('2×')],
    [closed('1×'), chose('2×'), null],
    [opening('1×'), chose('2×'), null],
    [open('1×'), chose('2×'), closed('2×')],
    [open('2×'), chose('0.25×'), closed('0.25×')],
    [open('5×'), chose('5×'), closed('5×')],
    [open('1.75×'), chose('1×'), closed('1×')],
    [closed('4×'), SEEN_OPEN, null],
    [opening('4×'), SEEN_OPEN, open('4×')],
    [open('4×'), SEEN_OPEN, null],
  ];
  for (const [state, event, next] of table) {
    it(`${show(state)}, ${show(event)}: ${next === null ? 'the same' : show(next)}`, () => {
      if (next === null) expectSame('choiceTransition', choiceTransition, [{ ...state }, { ...event }], `${event.type} changes nothing while ${state.status}`);
      else expectCall('choiceTransition', choiceTransition, [{ ...state }, { ...event }], next, `${event.type} while ${state.status}`);
    });
  }
  it('each of the eleven speeds can be chosen and is kept until the next arrival', () => {
    for (const speed of LABELS) {
      const walk = [CLICKED, SEEN_OPEN, chose(speed), CLICKED, SEEN_OPEN].reduce((now, event) => choiceTransition(deepFreeze(now), deepFreeze(event)), closed('1×'));
      assert.deepEqual(walk, open(speed), `${speed} stays chosen when the list opens again`);
      assert.deepEqual(choiceTransition(deepFreeze(walk), ARRIVED), closed('1×'), 'a new arrival is 1× again');
    }
  });
});

describe('choiceDifference', () => {
  const menu = (label, isOpen, options = isOpen ? LABELS : []) => ({ label, open: isOpen, options });
  const right = [
    [closed('1×'), menu('1×', false)],
    [closed('3×'), menu('3×', false)],
    [closed('0.25×'), menu('0.25×', false)],
    [open('1×'), menu('1×', true)],
    [open('1.25×'), menu('1.25×', true)],
  ];
  for (const [state, page] of right) {
    it(`${show(state)}: null for the right menu`, () => expectCall('choiceDifference', choiceDifference, [state, page], null, 'the menu shows the speed chosen'));
  }
  const wrong = [
    [closed('1×'), menu('2×', false), 'the speed is 2× though 1× is chosen'],
    [closed('3×'), menu('1×', false), 'choosing 3× did nothing'],
    [closed('2×'), menu('2', false), 'the label lacks its ×'],
    [closed('1×'), menu('1×', true), 'the list is open though nobody opened it'],
    [opening('2×'), menu('1×', true), 'the speed changed when the list opened'],
    [open('1×'), menu('1×', false), 'the list closed by itself'],
    [open('1×'), menu('1×', false, LABELS), 'the list closed by itself, though its speeds are still there'],
    [open('1×'), menu('2×', true), 'the speed is 2× before it was chosen'],
    [open('1×'), menu('1×', true, LABELS.slice(0, 10)), 'a missing speed: 5×'],
    [open('1×'), menu('1×', true, LABELS.slice(1)), 'a missing speed: 0.25×'],
    [open('1×'), menu('1×', true, LABELS.filter((label) => label !== '1×')), 'a missing speed: 1×'],
    [open('1×'), menu('1×', true, [...LABELS, '6×']), 'an extra speed'],
    [open('1×'), menu('1×', true, [...LABELS].reverse()), 'the speeds in the other order'],
    [open('1×'), menu('1×', true, ['0.5×', '0.25×', ...LABELS.slice(2)]), 'two speeds swapped'],
    [open('1×'), menu('1×', true, []), 'an open list with no speeds'],
    ...[closed('1×'), opening('1×'), open('1×')].map((state) => [state, null, 'there is no menu']),
  ];
  for (const [state, page, why] of wrong) {
    it(`${show(state)}: a difference when ${why}`, () => {
      const got = choiceDifference(deepFreeze(state), deepFreeze(page));
      assert.equal(typeof got, 'string', `choiceDifference should say something when ${why}, not ${show(got)}`);
      assert.ok(got.length > 0, `the difference when ${why} should say something`);
    });
  }
});
