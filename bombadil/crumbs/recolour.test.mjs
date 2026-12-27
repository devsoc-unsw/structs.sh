// recolour.ts: a theme switch while the stages rest changes colours and
// nothing else (3a.6). lookDifference compares the drawn shapes before and
// after: their number; then per shape its stage, tag and text, its box (1px of
// slack), its opacity (0.02), and, unless it is hidden (opacity 0), its fill
// and stroke against the measured pairing of the two themes (3 per channel).
// recolourTransition rests once the same place and shapes were seen for 300ms,
// keeps the look before a click, and compares once the look after was the same
// for 300ms, giving the difference once and the word `recoloured:<from>><to>`
// (`recoloured:back` when it is the same theme). Shapes and colours are written
// out by hand; the words of a difference are not pinned. Inputs are frozen, and
// an input that changes nothing must give back the same state.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { ACCENT, BLACK, CLEAR, COMPARE, DANGER, INK, MID, NODE, NONE, POINTER, rgb } from './headerTestKit.mjs';

const { lookDifference, recolourTransition } = await import('./recolour.ts');

const shape = (stage, tag, text, fill, stroke, opacity, box, line = 2) => ({ stage, tag, text, fill, stroke, line, opacity, box });
/** Two stages as `theme` draws them: nodes, a value, a pointer, a faded swap, a danger mark, a compare, black text, a hidden rect. */
const look = (theme) => [
  shape(0, 'rect', '', NODE[theme], INK[theme], 1, [100, 200, 140, 240]),
  shape(0, 'text', '8', INK[theme], NONE, 1, [116, 210, 124, 230]),
  shape(0, 'path', '', NONE, POINTER[theme], 1, [110, 160, 130, 196]),
  shape(0, 'rect', '', ACCENT[theme], INK[theme], 0.6, [150, 200, 190, 240]),
  shape(0, 'circle', '', DANGER[theme], CLEAR, 1, [200, 200, 220, 220]),
  shape(1, 'rect', '', COMPARE[theme], BLACK, 1, [100, 400, 140, 440]),
  shape(1, 'text', 'i', BLACK, NONE, 1, [116, 450, 124, 466]),
  shape(1, 'rect', '', NODE[theme], INK[theme], 0, [300, 400, 340, 440]),
];
const LIGHT = deepFreeze(look('light'));
const DARK = deepFreeze(look('dark'));
/** A copy of `shapes` with shape `i` changed by `change`. */
const changed = (shapes, i, change) => shapes.map((one, k) => (k === i ? { ...one, ...change } : one));
const moved = (shapes, by) => shapes.map((one) => ({ ...one, box: one.box.map((n) => n + by) }));

const differenceOf = (before, after, from, to, allowed) => lookDifference(deepFreeze(structuredClone(before)), deepFreeze(structuredClone(after)), from, to, allowed);
const expectNull = (before, after, from, to, why, allowed) => {
  const got = differenceOf(before, after, from, to, allowed);
  assert.equal(got, null, `lookDifference(${show(before)}, ${show(after)}, ${from}, ${to}) should be null because ${why}; it said ${show(got)}`);
};
const expectDiff = (before, after, from, to, wrong, allowed) => {
  const got = differenceOf(before, after, from, to, allowed);
  assert.equal(typeof got, 'string', `lookDifference(${show(before)}, ${show(after)}, ${from}, ${to}) should name a difference: ${wrong}; got ${show(got)}`);
  assert.ok(got.length > 0, `the difference for "${wrong}" should say something`);
  return got;
};

describe('lookDifference: a stage redrawn in the other theme', () => {
  const RIGHT = [
    ['every colour paired, light to dark', LIGHT, DARK, 'light', 'dark'],
    ['every colour paired, dark to light', DARK, LIGHT, 'dark', 'light'],
    ['no shapes at all', [], [], 'light', 'dark'],
    ['every box 0.04px off, as measured', LIGHT, moved(DARK, 0.04), 'light', 'dark'],
    ['every box 0.9px off, within 1px', LIGHT, moved(DARK, -0.9), 'light', 'dark'],
    ['an opacity 0.01 off', LIGHT, changed(DARK, 3, { opacity: 0.61 }), 'light', 'dark'],
    ['a paired colour 2 off in each channel', LIGHT, changed(DARK, 1, { fill: rgb(234, 240, 253) }), 'light', 'dark'],
    ['a paired colour 3 off in one channel', LIGHT, changed(DARK, 0, { fill: rgb(30, 27, 66) }), 'light', 'dark'],
    ['a colour 2 off light\'s ink comes to dark\'s ink', changed(LIGHT, 1, { fill: rgb(37, 33, 96) }), DARK, 'light', 'dark'],
    ['in the middle of a step, a colour on its way in both themes', changed(LIGHT, 3, { fill: MID.light }), changed(DARK, 3, { fill: MID.dark }), 'light', 'dark'],
    ['and on its way back', changed(DARK, 3, { stroke: MID.dark }), changed(LIGHT, 3, { stroke: MID.light }), 'dark', 'light'],
    ['a hidden shape is not compared by colour', LIGHT, changed(DARK, 7, { fill: rgb(1, 2, 3), stroke: MID.light }), 'light', 'dark'],
  ];
  for (const [why, before, after, from, to] of RIGHT) it(why, () => expectNull(before, after, from, to, why));
});

describe('lookDifference: numbers drawn before the web font came (B55)', () => {
  const number = (more) => changed(DARK, 1, more);
  it('a number 1.8px lower is fine with that allowance only', () => {
    expectNull(LIGHT, number({ box: [116, 211.8, 124, 230] }), 'light', 'dark', 'the font came', 'late font');
    for (const allowed of [null, 'refit', undefined]) expectDiff(LIGHT, number({ box: [116, 211.8, 124, 230] }), 'light', 'dark', `allowed ${allowed}`, allowed);
  });
  it('but not higher, 3px lower or across, nor a shape that is no text', () => {
    for (const box of [[116, 208.2, 124, 230], [116, 213, 124, 230], [117.5, 210, 124, 230]]) expectDiff(LIGHT, number({ box }), 'light', 'dark', `a number at ${show(box)}`, 'late font');
    expectDiff(LIGHT, changed(DARK, 0, { box: [100, 201.8, 140, 240] }), 'light', 'dark', 'a rect 1.8px lower', 'late font');
  });
});

describe('lookDifference: a stage fitted anew (B56)', () => {
  const nodes = (theme, zoom = 1, more = {}) => [[320, 400], [480, 400], [640, 460], [420, 500]].map(([x, y], i) => (
    shape(more.stage ?? 0, 'circle', '', NODE[theme], INK[theme], 1, [484 + (x - 484) * zoom, 450 + (y - 450) * zoom + (i === more.lone ? 1.5 : 0), 32 * zoom, 32 * zoom])));
  it('the whole stage zoomed by 0.6%, as measured, is fine', () => expectNull(nodes('light'), nodes('dark', 1.006), 'light', 'dark', 'the fit', 'refit'));
  it('but not with no allowance', () => {
    for (const allowed of [null, 'late font']) expectDiff(nodes('light'), nodes('dark', 1.012), 'light', 'dark', `allowed ${allowed}`, allowed);
  });
  it('nor a stage 3px further right, zoomed or not', () => {
    const aside = (shapes) => shapes.map((one) => ({ ...one, box: one.box.map((n, k) => (k === 0 ? n + 3 : n)) }));
    for (const zoom of [1, 1.002]) expectDiff(nodes('light'), aside(nodes('dark', zoom)), 'light', 'dark', `zoom ${zoom}`, 'refit');
  });
  it('so is one of two stages', () => {
    expectNull([...nodes('light'), ...nodes('light', 1, { stage: 1 })], [...nodes('dark'), ...nodes('dark', 1.006, { stage: 1 })], 'light', 'dark', 'the fit of the second', 'refit');
  });
  it('the arrow heads in the defs, empty at the corner of the window, do not hide the zoom (B59)', () => {
    const head = (theme) => shape(0, 'path', '', INK[theme], NONE, 1, [0, 0, 0, 0]);
    for (const zoom of [1.0073, 1.0057, 1.004]) expectNull([head('light'), ...nodes('light')], [head('dark'), ...nodes('dark', zoom)], 'light', 'dark', `zoom ${zoom} with an arrow head`, 'refit');
    expectDiff([head('light'), ...nodes('light')], [head('dark'), ...nodes('dark', 1.02)], 'light', 'dark', 'zoomed by 2% with an arrow head', 'refit');
    expectDiff([head('light'), ...nodes('light')], [head('dark'), ...nodes('dark', 1.0073)], 'light', 'dark', 'zoomed with no allowance', null);
  });
  it('a zoom by 2% is not', () => expectDiff(nodes('light'), nodes('dark', 1.02), 'light', 'dark', 'zoomed by 2%', 'refit'));
  it('nor one shape 1.5px off, zoomed or not', () => {
    for (const zoom of [1, 1.006]) for (const lone of [0, 1, 2, 3]) expectDiff(nodes('light'), nodes('dark', zoom, { lone }), 'light', 'dark', `shape ${lone} off at zoom ${zoom}`, 'refit');
  });
});

describe('lookDifference: switched back to the same theme', () => {
  it('the first look again', () => {
    expectNull(LIGHT, LIGHT, 'light', 'light', 'light, dark and light again draws what it drew');
    expectNull(DARK, DARK, 'dark', 'dark', 'dark, light and dark again');
  });
  it('every colour may be 3 off, a colour on its way too', () => {
    expectNull(LIGHT, changed(LIGHT, 1, { fill: rgb(38, 31, 97) }), 'light', 'light', 'ink 3 off');
    expectNull(changed(LIGHT, 3, { fill: MID.light }), changed(LIGHT, 3, { fill: rgb(40, 66, 131) }), 'light', 'light', 'a colour on its way, 2 off');
  });
  it('but no colour may change more', () => {
    expectDiff(LIGHT, changed(LIGHT, 1, { fill: INK.dark }), 'light', 'light', 'the ink was redrawn dark though the theme is light again');
    expectDiff(LIGHT, changed(LIGHT, 1, { fill: rgb(39, 34, 94) }), 'light', 'light', 'ink 4 off');
    expectDiff(changed(LIGHT, 3, { fill: MID.light }), changed(LIGHT, 3, { fill: rgb(39, 68, 134) }), 'light', 'light', 'a colour on its way, 4 off');
    expectDiff(LIGHT, changed(LIGHT, 2, { stroke: NONE }), 'light', 'light', 'the pointer lost its stroke');
  });
});

describe('lookDifference: one test per way a redraw can be wrong', () => {
  const WRONG = [
    ['a shape fewer', LIGHT, DARK.slice(1)],
    ['a shape more', LIGHT, [...DARK, shape(1, 'rect', '', NODE.dark, INK.dark, 1, [400, 400, 440, 440])]],
    ['a shape on another stage', LIGHT, changed(DARK, 5, { stage: 0 })],
    ['another kind of shape', LIGHT, changed(DARK, 4, { tag: 'rect' })],
    ['another text', LIGHT, changed(DARK, 1, { text: '9' })],
    ['two shapes in another order', LIGHT, [DARK[1], DARK[0], ...DARK.slice(2)]],
    ['a shape moved 1.5px', LIGHT, changed(DARK, 0, { box: [101.5, 200, 141.5, 240] })],
    ['a line 9px thick instead of 2px', LIGHT, changed(DARK, 2, { line: 9 })],
    ['a shape grew 2px', LIGHT, changed(DARK, 0, { box: [100, 200, 142, 240] })],
    ['a hidden shape moved', LIGHT, changed(DARK, 7, { box: [305, 400, 345, 440] })],
    ['an opacity 0.05 off', LIGHT, changed(DARK, 3, { opacity: 0.65 })],
    ['a hidden shape shown', LIGHT, changed(DARK, 7, { opacity: 1 })],
    ['a fill not redrawn', LIGHT, changed(DARK, 1, { fill: INK.light })],
    ['a stroke not redrawn', LIGHT, changed(DARK, 2, { stroke: POINTER.light })],
    ['a fill redrawn in the wrong colour of the table', LIGHT, changed(DARK, 0, { fill: INK.dark })],
    ['a paired colour 4 off in one channel', LIGHT, changed(DARK, 1, { fill: rgb(240, 238, 255) })],
    ['a stroke of none became black', LIGHT, changed(DARK, 1, { stroke: BLACK })],
    ['black became none', LIGHT, changed(DARK, 6, { fill: NONE })],
    ['black became the dark ink', LIGHT, changed(DARK, 5, { stroke: INK.dark })],
    ['transparent became none', LIGHT, changed(DARK, 4, { stroke: NONE })],
    ['a colour of the table out of one off the table', changed(LIGHT, 3, { fill: MID.light }), DARK],
    ['a colour on its way left as it was: the stage was not redrawn', changed(LIGHT, 3, { fill: MID.light }), changed(DARK, 3, { fill: MID.light })],
  ];
  for (const [why, before, after] of WRONG) it(why, () => expectDiff(before, after, 'light', 'dark', why));
});

describe('lookDifference: the first difference comes first', () => {
  const firstOf = (why, before, onlyFirst, both) => {
    const alone = expectDiff(before, onlyFirst, 'light', 'dark', why);
    const got = differenceOf(before, both, 'light', 'dark');
    assert.equal(got, alone, `${why}: lookDifference should give ${show(alone)}, as for the first alone; got ${show(got)}`);
  };
  it('the number of shapes before any shape', () => {
    firstOf('a shape fewer and the first moved', LIGHT, DARK.slice(0, -1), changed(DARK, 0, { box: [110, 200, 150, 240] }).slice(0, -1));
  });
  it('within a shape: text, box, opacity, fill, stroke', () => {
    const TEXT = { text: '9' };
    const BOX = { box: [112, 222, 132, 242] };
    const OPACITY = { opacity: 0.2 };
    const FILL = { fill: INK.light };
    const STROKE = { stroke: BLACK };
    const ORDER = [['text', TEXT], ['box', BOX], ['opacity', OPACITY], ['fill', FILL], ['stroke', STROKE]];
    for (let i = 0; i < ORDER.length; i += 1) {
      for (let j = i + 1; j < ORDER.length; j += 1) {
        firstOf(`${ORDER[i][0]} and ${ORDER[j][0]} wrong`, LIGHT, changed(DARK, 1, ORDER[i][1]), changed(DARK, 1, { ...ORDER[i][1], ...ORDER[j][1] }));
      }
    }
  });
});

// recolourTransition ---------------------------------------------------------------

const MOVING = { status: 'moving' };
const PLACE = 'r1:paused:5';
/** What the stages show at `now`: by default paused at PLACE in light, nothing clicked or done. */
const input = (now, more = {}) => ({ place: PLACE, theme: 'light', clicked: false, acted: false, shapes: LIGHT, now, ...more });
const click = (now, theme, shapes) => input(now, { clicked: true, theme, shapes });
const dark = (now, shapes = DARK) => input(now, { theme: 'dark', shapes });

/** Feeds the inputs from `start`; gives every answer. */
function feed(start, ...inputs) {
  let state = deepFreeze(structuredClone(start));
  return inputs.map((one) => {
    const answer = recolourTransition(state, deepFreeze(structuredClone(one)));
    state = answer.state;
    return answer;
  });
}
const lastOf = (start, ...inputs) => feed(start, ...inputs).at(-1);
const recolouredWords = (answer) => answer.words.filter((word) => word.startsWith('recoloured:'));
/** No answer but the one at `at` gives a difference or a recoloured word. */
function onlyAt(answers, at, why) {
  answers.forEach((answer, i) => {
    if (i === at) return;
    assert.equal(answer.difference, null, `${why}: answer ${i} should give no difference; got ${show(answer.difference)}`);
    assert.deepEqual(recolouredWords(answer), [], `${why}: answer ${i} should give no recoloured word; got ${show(answer.words)}`);
  });
}
/** Rested in light at PLACE since 0, seen at 0 and 350. */
const RESTED = [input(0), input(350)];

describe('recolourTransition: resting', () => {
  it('the first sight of a place rests from then', () => {
    const answer = lastOf(MOVING, input(1000));
    assert.deepEqual(answer.state, { status: 'resting', place: PLACE, theme: 'light', shapes: LIGHT, since: 1000 }, `moving, then ${show(input(1000))}: got ${show(answer.state)}`);
    assert.equal(answer.difference, null);
  });
  it('stays the same object while it shows the same', () => {
    const [{ state }] = feed(MOVING, input(0));
    for (const now of [50, 350, 5000]) {
      const got = recolourTransition(state, deepFreeze(input(now, { shapes: structuredClone(LIGHT) })));
      assert.equal(got.state, state, `resting, then the same place and shapes at ${now}, should give the same state object; got ${show(got.state)}`);
    }
  });
  it('moving stays the same object while there is no place', () => {
    const got = recolourTransition(deepFreeze({ ...MOVING }), deepFreeze(input(0, { place: null })));
    assert.equal(got.state.status, 'moving', `moving with no place should stay moving; got ${show(got.state)}`);
  });
  it('anything done, or no place, is moving', () => {
    for (const more of [{ acted: true }, { place: null }]) {
      const got = lastOf(MOVING, ...RESTED, input(400, more)).state;
      assert.deepEqual(got, MOVING, `rested, then ${show(more)}, should be moving; got ${show(got)}`);
    }
  });
});

describe('recolourTransition: a theme click', () => {
  it('from a stage at rest 300ms switches, keeping the look before', () => {
    const { state, difference } = lastOf(MOVING, ...RESTED, click(400, 'dark', DARK));
    assert.equal(difference, null, 'nothing is compared yet');
    const kept = { status: state.status, place: state.place, from: state.from, before: state.before, to: state.to };
    assert.deepEqual(kept, { status: 'switched', place: PLACE, from: 'light', before: LIGHT, to: 'dark' }, `rested in light, then a click: got ${show(state)}`);
  });
  it('too soon after the stages came to rest is moving, and nothing is checked', () => {
    const answers = feed(MOVING, input(0), click(250, 'dark', DARK), dark(300), dark(700), dark(1100));
    assert.deepEqual(answers[1].state, MOVING, `a click 250ms after the stages came to rest: got ${show(answers[1].state)}`);
    onlyAt(answers, -1, 'no check');
  });
  it('too soon after the shapes changed is moving too', () => {
    const changing = changed(LIGHT, 3, { opacity: 0.8 });
    const answers = feed(MOVING, input(0), input(400, { shapes: changing }), click(650, 'dark', DARK));
    assert.deepEqual(answers[2].state, MOVING, `the shapes changed at 400 and the click came at 650: got ${show(answers[2].state)}`);
  });
  it('too soon after the place changed is moving too', () => {
    const answers = feed(MOVING, input(0), input(400, { place: 'r1:paused:6' }), click(650, 'dark', DARK));
    assert.deepEqual(answers[2].state, MOVING, `the place changed at 400 and the click came at 650: got ${show(answers[2].state)}`);
  });
  it('while moving is moving', () => {
    const got = lastOf(MOVING, input(0, { acted: true }), click(500, 'dark', DARK));
    assert.deepEqual(got.state, MOVING, `a click while the stages move: got ${show(got.state)}`);
  });
});

describe('recolourTransition: the compare', () => {
  it('a redraw at rest: compared once the look after was the same 300ms, with no difference', () => {
    const answers = feed(MOVING, ...RESTED, click(400, 'dark', DARK), dark(450), dark(500), dark(800));
    const last = answers.at(-1);
    assert.equal(last.difference, null, `a right redraw should give no difference; got ${show(last.difference)}`);
    assert.deepEqual(recolouredWords(last), ['recoloured:light>dark'], `the answer that compares should say so; got ${show(last.words)}`);
    onlyAt(answers, answers.length - 1, 'one compare');
    const { status, place, theme, shapes } = last.state;
    assert.deepEqual({ status, place, theme, shapes }, { status: 'resting', place: PLACE, theme: 'dark', shapes: DARK }, `it rests in dark with the shapes seen now; got ${show(last.state)}`);
  });
  it('dark to light has its own word', () => {
    const answers = feed(MOVING, dark(0), dark(350), click(400, 'light', LIGHT), input(450), input(800));
    assert.deepEqual(recolouredWords(answers.at(-1)), ['recoloured:dark>light'], `got ${show(answers.at(-1).words)}`);
  });
  it('waits while the look after still changes, and compares the last one', () => {
    const answers = feed(MOVING, ...RESTED, click(400, 'dark', LIGHT), dark(450, LIGHT), dark(600), dark(850), dark(950));
    onlyAt(answers, 6, 'the look changed at 600, so no compare before 900');
    assert.equal(answers[6].difference, null, `the look compared is the dark one; got ${show(answers[6].difference)}`);
    assert.deepEqual(recolouredWords(answers[6]), ['recoloured:light>dark'], `got ${show(answers[6].words)}`);
  });
  it('stays the same object while the look after is the same and not yet compared', () => {
    const answers = feed(MOVING, ...RESTED, click(400, 'dark', DARK), dark(450), dark(500));
    const state = answers.at(-1).state;
    const got = recolourTransition(state, deepFreeze(dark(550, structuredClone(DARK))));
    assert.equal(got.state, state, `switched, then the same look at 550, should give the same state object; got ${show(got.state)}`);
  });
  it('waits while the page does not show its theme yet, and counts the 300ms from the last such look', () => {
    const late = (now) => ({ ...dark(now, LIGHT), settled: false });
    const answers = feed(MOVING, ...RESTED, click(400, 'dark', LIGHT), late(450), late(800), late(1200), dark(1250), dark(1600));
    onlyAt(answers, 7, 'no compare while the page shows the old theme');
    assert.equal(answers[7].difference, null, `the look compared is the dark one; got ${show(answers[7].difference)}`);
  });
  it('a stage left in the old colours: the difference, once', () => {
    const STALE = changed(DARK, 1, { fill: INK.light });
    const answers = feed(MOVING, ...RESTED, click(400, 'dark', STALE), dark(450, STALE), dark(800, STALE), dark(900, STALE), dark(1300, STALE));
    const compared = answers.findIndex((answer) => answer.difference !== null);
    assert.equal(compared, 4, `the difference should come at 800; got answers ${show(answers.map((answer) => answer.difference))}`);
    answers.slice(5).forEach((answer) => assert.equal(answer.difference, null, `a difference is given once; got ${show(answer.difference)}`));
  });
  it('a shape that moved: the difference', () => {
    const answers = feed(MOVING, ...RESTED, click(400, 'dark', moved(DARK, 3)), dark(450, moved(DARK, 3)), dark(800, moved(DARK, 3)));
    assert.equal(typeof answers.at(-1).difference, 'string', `a switch must move nothing; got ${show(answers.at(-1).difference)}`);
  });
});

describe('recolourTransition: what is allowed', () => {
  const lower = (now, more) => ({ ...dark(now, changed(DARK, 1, { box: [116, 211.8, 124, 230] })), ...more });
  it('goes to the compare: a late font before a run, nothing elsewhere', () => {
    const differences = ['late font', null].map((allowed) => feed(MOVING, ...RESTED, { ...lower(400, { allowed }), clicked: true }, lower(450, { allowed }), lower(800, { allowed })).at(-1).difference);
    assert.equal(differences[0], null);
    assert.equal(typeof differences[1], 'string');
  });
});

describe('recolourTransition: more clicks', () => {
  it('two clicks at once compare the first look with the last, as back', () => {
    const answers = feed(MOVING, ...RESTED, click(400, 'dark', DARK), click(450, 'light', LIGHT), input(500), input(900));
    const second = answers[3].state;
    assert.deepEqual({ status: second.status, from: second.from, before: second.before, to: second.to }, { status: 'switched', from: 'light', before: LIGHT, to: 'light' }, `the second click keeps the look before the first; got ${show(second)}`);
    assert.equal(answers.at(-1).difference, null, `the first look again; got ${show(answers.at(-1).difference)}`);
    assert.deepEqual(recolouredWords(answers.at(-1)), ['recoloured:back'], `got ${show(answers.at(-1).words)}`);
    onlyAt(answers, answers.length - 1, 'one compare');
  });
  it('two clicks at once that do not give the first look back: the difference', () => {
    const answers = feed(MOVING, ...RESTED, click(400, 'dark', DARK), click(450, 'light', DARK), input(500, { shapes: DARK }), input(900, { shapes: DARK }));
    assert.equal(typeof answers.at(-1).difference, 'string', `light, dark, light must draw light again; got ${show(answers.at(-1).difference)}`);
  });
  it('back after a compare: compared from the look it rested in', () => {
    const answers = feed(MOVING, ...RESTED, click(400, 'dark', DARK), dark(450), dark(800), click(1150, 'light', LIGHT), input(1200), input(1600));
    assert.deepEqual(recolouredWords(answers[4]), ['recoloured:light>dark'], `the first switch; got ${show(answers[4].words)}`);
    assert.equal(answers.at(-1).difference, null, `got ${show(answers.at(-1).difference)}`);
    assert.deepEqual(recolouredWords(answers.at(-1)), ['recoloured:dark>light'], `the switch back; got ${show(answers.at(-1).words)}`);
  });
});

describe('recolourTransition: a switch given up', () => {
  const SWITCHED = [...RESTED, click(400, 'dark', DARK), dark(450)];
  for (const [why, more] of [['anything done', { acted: true }], ['the place gone', { place: null }], ['the place changed', { place: 'r1:paused:6' }]]) {
    it(`${why} is moving, with nothing compared`, () => {
      const answers = feed(MOVING, ...SWITCHED, { ...dark(500), ...more }, dark(900), dark(1300));
      assert.deepEqual(answers[4].state, MOVING, `switched, then ${show(more)}: got ${show(answers[4].state)}`);
      onlyAt(answers, -1, 'no compare after the switch was given up');
    });
  }
});
