import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CLOSED_TOUR, diagnosticsEndTour, endsTour, isSameTourStep, nextAdvance, nextTourModel, readTour, SETTLED, TASK_GAP_MS } from './tourChecks.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
/** Frozen input: readTour must never mutate the DOM summary it is given. */
const expectTour = (dom, expected, why) => {
  const frozen = deepFreeze(dom);
  const actual = readTour(frozen);
  assert.deepEqual(actual, expected, `readTour(${show(frozen)}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
};

const dom = (tooltip = null, beacon = false, overlay = false) => ({ tooltip, beacon, overlay });
const tip = (title, actions) => ({ title, actions });
const WELCOME = 'Welcome to the debugger';

describe('readTour', () => {
  it('tooltip wins over beacon, beacon over overlay, else closed', () => {
    const tooltip = { status: 'tooltip', title: WELCOME, buttons: ['skip', 'primary'] };
    for (const [input, expected, why] of [
      [dom(), { status: 'closed' }, 'nothing of the tour on the page'],
      [dom(null, false, true), { status: 'between' }, 'overlay but neither tooltip nor beacon (the ~400ms gap between steps)'],
      [dom(null, true, false), { status: 'beacon' }, 'only the beacon'],
      [dom(null, true, true), { status: 'beacon' }, 'beacon wins over the overlay'],
      [dom(tip(WELCOME, ['skip', 'primary'])), tooltip, 'only the tooltip'],
      [dom(tip(WELCOME, ['skip', 'primary']), true, true), tooltip, 'tooltip wins over beacon and overlay'],
    ]) expectTour(input, expected, why);
  });
  it('keeps recognised buttons once each, in order', () => {
    for (const [actions, buttons, why] of [
      [['close', 'skip', 'primary'], ['close', 'skip', 'primary'], 'step 1 has no back'],
      [['close', 'back', 'primary'], ['close', 'back', 'primary'], 'the last step has no skip'],
      [['primary', 'back', 'skip', 'close'], ['primary', 'back', 'skip', 'close'], 'page order is kept, not sorted'],
      [['primary', 'primary', 'back', 'primary'], ['primary', 'back'], 'duplicates removed, first position kept'],
      [['next', 'primary', ''], ['primary'], 'unknown actions are ignored'],
    ]) expectTour(dom(tip(WELCOME, actions)), { status: 'tooltip', title: WELCOME, buttons }, why);
  });
  it('a buttonless tooltip is a task step picked by its title', () => {
    for (const [title, actions, task] of [
      ['Opening the Root Directory', [], 'openRoot'],
      ['Opening a file', [], 'openFile'],
      ['Compiling the Code', [], 'compile'],
      ['Compiling the Code', ['next', 'done'], 'compile'],
    ]) expectTour(dom(tip(title, actions), true, true), { status: 'task', title, task }, `"${title}" with actions ${show(actions)} has no recognised button`);
  });
  it('a task title with a recognised button is an ordinary tooltip', () => {
    expectTour(dom(tip('Opening a file', ['close'])), { status: 'tooltip', title: 'Opening a file', buttons: ['close'] }, 'it has a button to go on with');
  });
  it('a buttonless tooltip with an unknown title is a dead end', () => {
    for (const [title, actions, why] of [
      [WELCOME, [], 'no buttons and not a task title'],
      ['', ['next'], 'no title and only unknown actions'],
    ]) {
      const input = deepFreeze(dom(tip(title, actions), false, true));
      const actual = readTour(input);
      assert.equal(actual.status, 'invalid', `readTour(${show(input)}) should be invalid because ${why}; got ${show(actual)}`);
      assert.ok(typeof actual.reason === 'string' && actual.reason.length > 0, `readTour(${show(input)}) should give a non-empty reason; got ${show(actual.reason)}`);
    }
  });
});

describe('isSameTourStep', () => {
  const tooltip = (title, buttons = ['primary']) => ({ status: 'tooltip', title, buttons });
  const task = (title, kind) => ({ status: 'task', title, task: kind });
  const OPEN_FILE = task('Opening a file', 'openFile');
  const cases = [
    [{ status: 'closed' }, { status: 'closed' }, true, 'both closed'],
    [{ status: 'beacon' }, { status: 'beacon' }, true, 'both beacon'],
    [{ status: 'between' }, { status: 'between' }, true, 'both between'],
    [{ status: 'invalid', reason: 'x' }, { status: 'invalid', reason: 'y' }, true, 'same status; only tooltip and task compare titles'],
    [tooltip(WELCOME), tooltip(WELCOME, ['back', 'primary']), true, 'same title; buttons do not matter'],
    [OPEN_FILE, OPEN_FILE, true, 'same task step'],
    [tooltip(WELCOME), tooltip('The Console'), false, 'another title'],
    [OPEN_FILE, task('Compiling the Code', 'compile'), false, 'another task'],
    [tooltip('Opening a file'), OPEN_FILE, false, 'same title, different status'],
    [{ status: 'beacon' }, { status: 'between' }, false, 'different status'],
    [{ status: 'closed' }, tooltip(WELCOME), false, 'the tour opened'],
    [tooltip(WELCOME), { status: 'beacon' }, false, 'the tooltip became a beacon'],
  ];
  it('compares status, and the title for tooltip and task', () => {
    for (const [a, b, expected, why] of cases) {
      for (const [x, y] of [[a, b], [b, a]]) {
        const [fx, fy] = [deepFreeze(x), deepFreeze(y)];
        const actual = isSameTourStep(fx, fy);
        assert.equal(actual, expected, `isSameTourStep(${show(fx)}, ${show(fy)}) should be ${expected} because ${why}; got ${show(actual)}`);
      }
    }
  });
});

describe('endsTour', () => {
  const tooltip = (title) => ({ status: 'tooltip', title, buttons: ['back', 'primary', 'close'] });
  const LAST = tooltip('Enjoy Structs.sh!');
  it('Skip or the X, or going on from the last step, ends the tour', () => {
    for (const [view, label, expected, why] of [
      [tooltip(WELCOME), 'Skip', true, 'Skip ends it from any step'],
      [LAST, 'Last', true, 'the last step is done'],
      [LAST, 'Close', true, 'the X on the last step has no next step to go to'],
      [LAST, 'Back', false, 'Back returns to an earlier step'],
      [tooltip(WELCOME), 'Next (1 of 18)', false, 'there are more steps'],
      [tooltip(WELCOME), 'Close', true, 'the X ends the tour from any step'],
      [{ status: 'task', title: 'Compiling the Code', task: 'compile' }, 'Compile', false, 'the tour must come back after a task'],
      [{ status: 'beacon' }, 'Open the dialog', false, 'a beacon opens its step'],
      [{ status: 'closed' }, 'Skip', false, 'no tour is open'],
    ]) {
      const actual = endsTour(deepFreeze(view), label);
      assert.equal(actual, expected, `endsTour(${show(view)}, ${show(label)}) should be ${expected} because ${why}; got ${show(actual)}`);
    }
  });
});

describe('nextAdvance', () => {
  const step = (title) => ({ status: 'tooltip', title, buttons: ['primary'] });
  const waiting = (from) => ({ status: 'awaiting', from });
  const [ONE, TWO, BEACON, BETWEEN, CLOSED] = [step('One'), step('Two'), { status: 'beacon' }, { status: 'between' }, { status: 'closed' }];
  it('a click waits until the tour settles on a different step', () => {
    for (const [advance, clicked, view, expected, why] of [
      [SETTLED, null, ONE, SETTLED, 'nothing was clicked'],
      [SETTLED, ONE, TWO, SETTLED, 'the click moved on within one state'],
      [SETTLED, ONE, ONE, waiting(ONE), 'the step has not changed yet'],
      [SETTLED, ONE, BETWEEN, waiting(ONE), 'nothing is shown yet'],
      [waiting(ONE), null, BETWEEN, waiting(ONE), 'still nothing shown'],
      [waiting(ONE), null, ONE, waiting(ONE), 'the same step came back: blinking is not advancing'],
      [waiting(ONE), null, TWO, SETTLED, 'the next step is shown'],
      [waiting(ONE), null, BEACON, SETTLED, 'the next step shows as a beacon'],
      [waiting(ONE), null, CLOSED, SETTLED, 'the tour closed (tourClosesOnlyWhenEnded judges that)'],
      [waiting(ONE), TWO, TWO, waiting(TWO), 'a newer click is waited for instead'],
    ]) {
      const actual = nextAdvance(deepFreeze(advance), deepFreeze(clicked), deepFreeze(view));
      assert.deepEqual(actual, expected, `nextAdvance(${show(advance)}, ${show(clicked)}, ${show(view)}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
    }
  });
});

const program = { name: 'main.c', expected: 'either' };
const rejected = { status: 'rejected', requestId: 2, program };

it('diagnostics end the tour only for a new rejection with the console visible', () => {
  const idle = { status: 'idle' };
  const pending = { status: 'compiling', requestId: 2, program, interruptions: 0 };
  const started = { status: 'started', requestId: 2, program };
  for (const [before, after, visible, expected, why] of [
    [pending, rejected, true, true, 'the pending request failed'],
    [idle, rejected, true, true, 'the first compile failed immediately'],
    [{ ...rejected, requestId: 1 }, rejected, true, true, 'a second compile failed immediately'],
    [rejected, { ...rejected }, true, false, 'the same rejection is still visible'],
    [pending, rejected, false, false, 'the console is hidden'],
    [pending, started, true, false, 'the compile succeeded'],
    [idle, pending, true, false, 'the compile has not settled'],
  ]) {
    const actual = diagnosticsEndTour(deepFreeze(before), deepFreeze(after), visible);
    assert.equal(actual, expected, `diagnosticsEndTour(${show(before)}, ${show(after)}, ${visible}) should be ${expected} because ${why}`);
  }
});

describe('nextTourModel', () => {
  const NONE = dom();
  const task = (title) => dom(tip(title, []), false, true);
  const input = (page, now, click = { kind: 'none' }) => ({ dom: page, now, click });
  const advancing = (label) => ({ kind: 'advancing', label });
  /** Runs the inputs in order and returns the last model. */
  const run = (...inputs) => inputs.reduce((model, i) => nextTourModel(deepFreeze(model), deepFreeze(i)), CLOSED_TOUR);
  const expectAfter = (inputs, expected, why) => {
    const { view, endedByUser } = run(...inputs);
    const actual = { status: view.status, endedByUser };
    assert.deepEqual(actual, expected, `after ${show(inputs)} the tour should be ${show(expected)} because ${why}; got ${show(actual)}`);
  };
  const COMPILE = input(task('Compiling the Code'), 0);
  const DONE = advancing('Compile');
  it('after a task the tour is between steps until the gap runs out', () => {
    for (const [inputs, status, why] of [
      [[COMPILE, input(NONE, 10, DONE)], 'between', 'the task was just done'],
      [[COMPILE, input(NONE, 10, DONE), input(NONE, TASK_GAP_MS)], 'between', 'the gap has not run out'],
      [[COMPILE, input(NONE, 10, DONE), input(NONE, 11 + TASK_GAP_MS)], 'closed', 'the tour never came back'],
      [[COMPILE, input(COMPILE.dom, 10, DONE), input(NONE, 40)], 'between', 'the old tooltip lingering for one state must not cancel the gap'],
      [[COMPILE, input(COMPILE.dom, 10, DONE), input(COMPILE.dom, 40), input(NONE, 70)], 'between', 'nor lingering for two states'],
      [[COMPILE, input(NONE, 10, DONE), input(dom(tip('Compilation Results', ['primary'])), 500), input(NONE, 600)], 'closed', 'the next step ended the gap, then vanished'],
      [[COMPILE, input(NONE, 10, DONE), input(dom(null, true), 500), input(NONE, 600)], 'closed', 'the beacon ended the gap, then vanished'],
      [[COMPILE, input(NONE, 10)], 'closed', 'no task was done, so there is no gap to excuse it'],
    ]) expectAfter(inputs, { status, endedByUser: false }, why);
  });
  it('visible diagnostics close the tour and settle Compile immediately or during the gap', () => {
    for (const inputs of [
      [COMPILE, { ...input(NONE, 10, DONE), diagnostics: true }],
      [COMPILE, input(NONE, 10, DONE), { ...input(NONE, 50), diagnostics: true }],
    ]) {
      const { view, advance } = run(...inputs);
      assert.equal(view.status, 'closed', `after ${show(inputs)} diagnostics should end the gap immediately`);
      assert.deepEqual(advance, SETTLED, `after ${show(inputs)} Compile should no longer await another step`);
      assert.equal(run(...inputs, input(NONE, 60)).view.status, 'closed', `after ${show(inputs)} the gap must stay closed`);
    }
  });
  it('a restarted tour keeps its task gap while old diagnostics remain visible', () => {
    const restarted = input(dom(tip(WELCOME, ['primary'])), 20, { kind: 'restart' });
    const diagnostics = diagnosticsEndTour(rejected, { ...rejected }, true);
    const inputs = [
      COMPILE, { ...input(NONE, 10, DONE), diagnostics: true }, restarted,
      input(task('Opening a file'), 30), { ...input(NONE, 40, advancing('main.c')), diagnostics },
    ];
    expectAfter(inputs, { status: 'between', endedByUser: false }, 'the rejection belongs to the previous tour');
    assert.equal(run(...inputs).advance.status, 'awaiting', `after ${show(inputs)} the new tour still awaits its next step`);
  });
  it('remembers whether the user ended the tour, until it is restarted', () => {
    const FIRST = input(dom(tip(WELCOME, ['skip', 'primary']), false, true), 0);
    const SKIPPED = input(NONE, 10, advancing('Skip'));
    expectAfter([FIRST, SKIPPED], { status: 'closed', endedByUser: true }, 'Skip was clicked');
    expectAfter([FIRST, SKIPPED, input(NONE, 50)], { status: 'closed', endedByUser: true }, 'it stays ended');
    expectAfter([FIRST, SKIPPED, input(FIRST.dom, 50, { kind: 'restart' })], { status: 'tooltip', endedByUser: false }, 'a restarted tour has not been ended yet');
    expectAfter([FIRST, input(NONE, 10)], { status: 'closed', endedByUser: false }, 'it vanished on its own');
  });
  it('Close or Skip before the last step waits until the tour closes (B6)', () => {
    const FIRST = input(dom(tip(WELCOME, ['close', 'skip', 'primary']), false, true), 0);
    const BEACON = dom(null, true);
    const MENU = dom(tip('The Onboarding Menu', ['close', 'back', 'skip', 'primary']), false, true);
    for (const label of ['Close', 'Skip']) {
      for (const [inputs, why] of [
        [[FIRST, input(BEACON, 10, advancing(label))], 'a beacon for the next step is still the tour'],
        [[FIRST, input(dom(null, false, true), 10, advancing(label)), input(BEACON, 20)], 'the beacon came after the overlay alone'],
        [[FIRST, input(MENU, 10, advancing(label))], 'the next step opened instead'],
      ]) {
        const { advance } = run(...inputs);
        assert.equal(advance.status, 'awaiting', `after ${show(inputs)} ${label} should still await a closed tour because ${why}; got ${show(advance)}`);
      }
      const closed = [FIRST, input(BEACON, 10, advancing(label)), input(NONE, 20)];
      const { view, advance, endedByUser } = run(...closed);
      const actual = { status: view.status, advance, endedByUser };
      const expected = { status: 'closed', advance: SETTLED, endedByUser: true };
      assert.deepEqual(actual, expected, `after ${show(closed)} ${label} has closed the tour, so it should be ${show(expected)}; got ${show(actual)}`);
    }
    // Close -> closed -> beacon without a restart keeps endedByUser true so tourStaysClosedWhenEnded catches it.
    const reopened = run(FIRST, input(NONE, 10, advancing('Close')), input(BEACON, 20));
    assert.deepEqual(
      { status: reopened.view.status, endedByUser: reopened.endedByUser },
      { status: 'beacon', endedByUser: true },
      'a stray beacon after Close -> closed must keep endedByUser true so tourStaysClosedWhenEnded flags it',
    );
  });
  it('waits for a clicked step to change', () => {
    const FIRST = input(dom(tip(WELCOME, ['primary']), false, true), 0);
    const { advance } = run(FIRST, input(FIRST.dom, 10, advancing('Next (1 of 18)')));
    assert.equal(advance.status, 'awaiting', `the same step after Next should be awaited; got ${show(advance)}`);
  });
});
