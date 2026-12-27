// mousePlan.ts (3a.7e): where the mouse spec's generator drags and wheels on a
// drawing, and the acts of each segment of a game. A point is kept on the
// page, 8px in from its edges by default, in whole pixels. A drag starts well
// inside a stage and ends inside it, on the page's margin outside it, or on
// the other stage; a wheel lands inside a stage, on a wide one now and then
// well off its centre (so a zoom about the stage's centre would show). A zoom
// to its limit wheels until the drawing is moved, at the limit, and was
// wheeled there once more. A game's segments visit a drawing and end in Run,
// a natural wait (a run left to end by itself, at a speed set before Run) or
// Skip, and once over the next crumb. The policies are checked on every
// combination of the random choices given; act names other than those the
// contract fixes are not pinned. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, seededRandom, show } from './crumbsTestKit.mjs';
import { FOLLOWING_W, guessedAt, movedTo, view } from './cameraTestKit.mjs';

const { clampPoint, dragEndpoints, limitWheel, segmentActs, wheelOrigin } = await import('./mousePlan.ts');
const { PHONE_SIZES } = await import('./mousePhone.ts');

const rect = (x, y, width, height) => ({ x, y, width, height });
const pt = (x, y) => ({ x, y });
const PAGE = { width: 1280, height: 800 };
/** Quicksort's measured stage, and two stages like insertion's. */
const QUICK = rect(65.984375, 290.671875, 836.8282, 216);
const TOP = rect(100, 200, 600, 240);
const BOTTOM = rect(100, 480, 600, 240);
const SMALL = [rect(100, 100, 39, 200), rect(100, 100, 200, 39)];

const inside = (p, r) => p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height;
const onPage = (p, page) => p.x >= 0 && p.x < page.width && p.y >= 0 && p.y < page.height;
const call = (name, fn, args) => {
  const frozen = args.map(deepFreeze);
  return [fn(...frozen), `${name}(${frozen.map(show).join(', ')})`];
};

describe('clampPoint: on the page, `margin` in from its edges, in whole pixels', () => {
  const cases = [
    [[pt(300.4, 200.6), PAGE], pt(300, 201), 'well inside: only rounded'],
    [[pt(-50, -0.5), PAGE], pt(8, 8), 'never negative: 8px in by default'],
    [[pt(5000, 900), PAGE], pt(1272, 792), 'past the far edges: 8px in from them'],
    [[pt(-3, 795), PAGE, 20], pt(20, 780), 'a margin of 20'],
    [[pt(5, 5), PAGE, 0], pt(5, 5), 'a margin of 0 keeps a point already on the page'],
  ];
  for (const [args, wanted, why] of cases) {
    it(why, () => {
      const [got, said] = call('clampPoint', clampPoint, args);
      assert.deepEqual(got, wanted, `${said} should be ${show(wanted)} because ${why}; got ${show(got)}`);
    });
  }
});

describe('dragEndpoints: a drag from well inside a stage, never off the page', () => {
  const cases = [
    ['inside', QUICK, null, (to) => inside(to, QUICK), 'it ends inside the stage'],
    ['inside', TOP, BOTTOM, (to) => inside(to, TOP), 'it ends inside the stage'],
    ['outside', QUICK, null, (to) => !inside(to, QUICK), 'it ends on the margin outside the stage'],
    ['outside', BOTTOM, TOP, (to) => !inside(to, BOTTOM), 'it ends outside the stage'],
    ['across', TOP, BOTTOM, (to) => inside(to, BOTTOM), 'it ends on the other stage'],
    ['across', BOTTOM, TOP, (to) => inside(to, TOP), 'it ends on the other stage'],
  ];
  for (const [mode, stage, other, ends, why] of cases) {
    it(`${mode} from ${show(stage)}`, () => {
      const [got, said] = call('dragEndpoints', dragEndpoints, [stage, mode, PAGE, other]);
      assert.ok(got !== null && typeof got === 'object', `${said} should be a drag because the stage is large enough; got ${show(got)}`);
      const { from, to } = got;
      assert.ok(inside(from, stage) && onPage(from, PAGE), `${said} should start inside the stage and on the page; got ${show(got)}`);
      assert.ok(onPage(to, PAGE), `${said} should end on the page; got ${show(got)}`);
      assert.ok(ends(to), `${said} should be a drag where ${why}; got ${show(got)}`);
      assert.ok(from.x !== to.x || from.y !== to.y, `${said} should move the pointer, as a drag of (0, 0) is a click; got ${show(got)}`);
    });
  }
  it('none from a stage too small to drag on', () => {
    for (const stage of SMALL) {
      for (const mode of ['inside', 'outside']) {
        const [got, said] = call('dragEndpoints', dragEndpoints, [stage, mode, PAGE]);
        assert.equal(got, null, `${said} should be null because the stage is under 40px across; got ${show(got)}`);
      }
    }
  });
  it('none across without another stage', () => {
    for (const other of [undefined, null]) {
      const [got, said] = call('dragEndpoints', dragEndpoints, other === undefined ? [TOP, 'across', PAGE] : [TOP, 'across', PAGE, other]);
      assert.equal(got, null, `${said} should be null because there is no other stage to drag onto; got ${show(got)}`);
    }
  });
});

describe('wheelOrigin: a point inside a stage, on a wide one now and then off its centre', () => {
  for (const stage of [QUICK, TOP, BOTTOM, rect(300, 300, 60, 60)]) {
    for (const offCentre of [false, true]) {
      it(`${show(stage)}, off the centre: ${offCentre}`, () => {
        const [got, said] = call('wheelOrigin', wheelOrigin, [stage, offCentre, PAGE]);
        assert.ok(got !== null && inside(got, stage) && onPage(got, PAGE), `${said} should be a point inside the stage and on the page; got ${show(got)}`);
        if (offCentre && stage.width >= 200) {
          const centre = pt(stage.x + stage.width / 2, stage.y + stage.height / 2);
          const away = Math.hypot(got.x - centre.x, got.y - centre.y);
          assert.ok(away >= 60, `${said} should be at least 60px from the stage's centre ${show(centre)}, so a zoom about the centre would show; it is ${away}px (got ${show(got)})`);
        }
      });
    }
  }
  it('none on a stage too small to wheel on', () => {
    for (const stage of SMALL) {
      for (const offCentre of [false, true]) {
        const [got, said] = call('wheelOrigin', wheelOrigin, [stage, offCentre, PAGE]);
        assert.equal(got, null, `${said} should be null because the stage is under 40px across; got ${show(got)}`);
      }
    }
  });
});

describe('limitWheel: wheel to a limit and once more there', () => {
  const wheels = (camera, way, wheeledAtLimit, why) => {
    const [got, said] = call('limitWheel', limitWheel, [camera, way, wheeledAtLimit]);
    const ok = got !== null && Number.isFinite(got.deltaY) && (way === 'in' ? got.deltaY <= -100 : got.deltaY >= 100);
    assert.ok(ok, `${said} should be { deltaY } ${way === 'in' ? '<= -100' : '>= 100'}, enough to reach the limit in a few wheels, because ${why}; got ${show(got)}`);
  };
  const done = (camera, way, why) => {
    const [got, said] = call('limitWheel', limitWheel, [camera, way, true]);
    assert.equal(got, null, `${said} should be null because ${why}; got ${show(got)}`);
  };
  it('in: wheels up until moved at 3 and wheeled there', () => {
    wheels(FOLLOWING_W, 'in', false, 'a followed view is not known to be at its limit');
    wheels(FOLLOWING_W, 'in', true, 'not even after a wheel');
    wheels(movedTo(view(0, 0, 2)), 'in', true, '2 is under 3');
    wheels(movedTo(view(0, 0, 3)), 'in', false, 'at 3 it must be wheeled there once more');
    wheels(guessedAt(view(0, 0, 3), view(0, 0, 1)), 'in', true, 'a guessed view is not known yet');
    done(movedTo(view(0, 0, 3)), 'in', 'it is at 3 and was wheeled there');
  });
  it('out: wheels down until moved at 0.3 or under and wheeled there', () => {
    wheels(FOLLOWING_W, 'out', true, 'a followed view is not known to be at its limit');
    wheels(movedTo(view(0, 0, 0.5)), 'out', true, '0.5 is over 0.3');
    wheels(movedTo(view(0, 0, 0.3)), 'out', false, 'at 0.3 it must be wheeled there once more');
    wheels(movedTo(view(0, 0, 3)), 'out', true, '3 is the other limit');
    done(movedTo(view(0, 0, 0.3)), 'out', 'it is at 0.3 and was wheeled there');
    done(movedTo(view(0, 0, 0.2)), 'out', 'a fit under 0.3 cannot go lower');
  });
});

/** Random choices: always and never, and seeded ones; weighs taking the heaviest, the first that can be, or a seeded one. */
const CHANCES = { always: () => () => true, never: () => () => false, seeded: (seed) => { const r = seededRandom(seed); return (p) => r() < p; } };
const WEIGHS = {
  heaviest: () => (options) => options.reduce((best, o) => (o[0] > 0 && (best === null || o[0] > best[0]) ? o : best), null)?.[1] ?? null,
  first: () => (options) => options.find(([w]) => w > 0)?.[1] ?? null,
  seeded: (seed) => {
    const r = seededRandom(seed + 7);
    return (options) => {
      const live = options.filter(([w]) => w > 0);
      let left = r() * live.reduce((sum, [w]) => sum + w, 0);
      return live.find(([w]) => (left -= w) < 0)?.[1] ?? live.at(-1)?.[1] ?? null;
    };
  },
};
const TIMES = { allOwed: () => 0, noneOwed: () => 3 };

/** segmentActs on every combination, each checked by `check(acts, said)`. */
function everyWay(segment, base, check) {
  for (const [timesName, times] of Object.entries(TIMES)) {
    for (const chanceName of Object.keys(CHANCES)) {
      for (const weighName of Object.keys(WEIGHS)) {
        for (const seed of chanceName === 'seeded' || weighName === 'seeded' ? [1, 2, 3, 4] : [0]) {
          const at = { ...base, times, chance: CHANCES[chanceName](seed), weigh: WEIGHS[weighName](seed) };
          const acts = segmentActs(deepFreeze({ ...segment }), at);
          const said = `segmentActs(${show(segment)}, ${show({ ...base, times: timesName, chance: chanceName, weigh: weighName, seed })})`;
          assert.ok(Array.isArray(acts) && acts.every((a) => a && typeof a.type === 'string'), `${said} should be a list of acts; got ${show(acts)}`);
          check(acts, said, base, timesName);
        }
      }
    }
  }
}
const types = (acts) => acts.map((a) => a.type);
const visits = (acts, said, base) =>
  assert.ok(acts.some((a) => Number.isInteger(a.drawing) && a.drawing >= 0 && a.drawing < base.drawings), `${said} should visit a drawing (an act on drawing 0 to ${base.drawings - 1}); got ${show(acts)}`);
const endsWith = (type) => (acts, said) => assert.equal(acts.at(-1)?.type, type, `${said} should end with ${type}; got ${show(types(acts))}`);

describe('segmentActs: before a try', () => {
  for (const [reply, drawings] of [['quicksort', 1], ['insertion', 2], ['upset', 2]]) {
    it(`${reply}: a visit, then Run`, () => everyWay({ kind: 'before', k: 0 }, { drawings, over: false, reply }, (acts, said, base) => { visits(acts, said, base); endsWith('run')(acts, said); }));
  }
  for (const [reply, drawings] of [['quicksort', 1], ['insertion', 2]]) {
    it(`${reply}: a natural run owed sets the speed before Run`, () => {
      everyWay({ kind: 'before', k: 0 }, { drawings, over: false, reply }, (acts, said, _base, timesName) => {
        if (timesName !== 'allOwed') return;
        const speed = acts.findIndex((a) => a.type === 'speed');
        assert.ok(speed >= 0 && speed < acts.length - 1 && acts.at(-1).type === 'run', `${said} should set the speed before Run, as held:natural:${drawings === 1 ? 'one' : 'two'} is owed and ${reply} is no long run; got ${show(types(acts))}`);
      });
    });
  }
});

describe('segmentActs: a try', () => {
  for (const [reply, drawings] of [['quicksort', 1], ['insertion', 2]]) {
    it(`${reply}, left to end by itself: a visit, then a natural wait, never Skip`, () => everyWay({ kind: 'try', k: 1 }, { drawings, over: false, reply, natural: true }, (acts, said, base) => {
      visits(acts, said, base);
      endsWith('naturalWait')(acts, said);
      assert.ok(!types(acts).includes('skip'), `${said} should never Skip a run left to end by itself; got ${show(types(acts))}`);
    }));
    it(`${reply}, skipped: a visit, a hold, then Skip`, () => everyWay({ kind: 'try', k: 1 }, { drawings, over: false, reply, natural: false }, (acts, said, base) => {
      visits(acts, said, base);
      assert.ok(types(acts).includes('hold'), `${said} should leave the run alone a while; got ${show(types(acts))}`);
      endsWith('skip')(acts, said);
    }));
  }
});

describe('segmentActs: once over', () => {
  for (const [reply, drawings] of [['quicksort', 1], ['insertion', 2]]) {
    it(`${reply}: a visit, then the next crumb`, () => everyWay({ kind: 'replay', k: 3 }, { drawings, over: true, reply }, (acts, said, base) => { visits(acts, said, base); endsWith('next')(acts, said); }));
  }
});

describe('segmentActs: after a try, with tries left', () => {
  for (const [reply, drawings] of [['quicksort', 1], ['insertion', 2]]) {
    it(`${reply}: a visit, then Run again`, () => everyWay({ kind: 'replay', k: 0 }, { drawings, over: false, reply }, (acts, said, base) => { visits(acts, said, base); endsWith('run')(acts, said); }));
  }
});

describe('segmentActs: a click during a try', () => {
  const clicksOf = (acts) => acts.filter((a) => a.type === 'clickDrawing').map((a) => a.drawing);
  for (const natural of [false, true]) {
    for (const [reply, drawings] of [['quicksort', 1], ['avl', 1], ['insertion', 2]]) {
      it(`${reply}, natural ${natural}: a clicked drawing is moved by nothing else in the try`, () => everyWay({ kind: 'try', k: 0 }, { drawings, over: false, reply, natural }, (acts, said, _base, timesName) => {
        const clicked = clicksOf(acts);
        const moved = acts.filter((a) => a.type === 'visit' || a.type === 'limit').map((a) => a.drawing);
        assert.ok(clicked.every((drawing) => !moved.includes(drawing)), `${said} should leave a clicked drawing alone, or the click proves nothing; got ${show(acts)}`);
        if (timesName !== 'allOwed') return;
        const wanted = drawings === 1 && natural ? 0 : 1;
        assert.equal(clicked.length, wanted, `${said} should click ${wanted} drawings, as the click is owed${wanted === 0 ? ' but the only drawing must be moved in a run left to end by itself' : ''}; got ${show(acts)}`);
        if (drawings === 2) assert.equal(new Set(moved).size, 1, `${said} should move only the other drawing; got ${show(acts)}`);
      }));
    }
  }
  it('before the first run while owed, before anything moves the drawing', () => {
    everyWay({ kind: 'before', k: 0 }, { drawings: 1, over: false, reply: 'quicksort' }, (acts, said, _base, timesName) => {
      const at = types(acts).indexOf('clickDrawing');
      assert.ok(timesName === 'allOwed' ? at === 0 : at <= 0, `${said} should click the drawing first, if at all, as it must still follow; got ${show(types(acts))}`);
    });
  });
  it('none after a try or once over, where nothing would show it', () => {
    for (const [segment, over] of [[{ kind: 'replay', k: 0 }, false], [{ kind: 'replay', k: 2 }, true]]) {
      everyWay(segment, { drawings: 1, over, reply: 'avl' }, (acts, said) => assert.deepEqual(clicksOf(acts), [], `${said} should click no drawing; got ${show(acts)}`));
    }
  });
});

describe('segmentActs: phone viewport resizes (3a.8e)', () => {
  const plan = (segment, over) => segmentActs(deepFreeze(segment), {
    drawings: 1, over: false, reply: 'quicksort', natural: false,
    times: () => 1, chance: () => false, weigh: WEIGHS.first(), phone: true, viewport: PHONE_SIZES.portrait, ...over,
  });
  const resizes = (acts) => acts.filter((a) => a.type === 'resize');
  const before = (acts, first, second) => {
    const [a, b] = [acts.findIndex((x) => x.type === first), acts.findIndex((x) => x.type === second)];
    assert.ok(a >= 0 && b >= 0 && a < b, `expected ${first} (${a}) before ${second} (${b}) in ${show(types(acts))}`);
  };

  it('never schedules resizes on desktop or during a try', () => {
    for (const seg of [{ kind: 'before', k: 0 }, { kind: 'replay', k: 0 }, { kind: 'replay', k: 2 }]) {
      assert.deepEqual(resizes(plan(seg, { phone: false, viewport: PAGE, times: () => 0, chance: () => true })), []);
    }
    for (const viewport of Object.values(PHONE_SIZES)) {
      assert.deepEqual(resizes(plan({ kind: 'try', k: 0 }, { viewport, times: () => 0, chance: () => true })), []);
    }
  });

  it('selects owed destinations before visits in before, and schedules resize:moved after visits', () => {
    const land = plan({ kind: 'before', k: 0 }, { times: (w) => (w === 'resize:landscape' ? 0 : 1) });
    assert.deepEqual(resizes(land), [{ type: 'resize', size: 'landscape' }]);
    before(land, 'resize', 'visit');

    const narrow = plan({ kind: 'before', k: 0 }, { times: (w) => (w === 'resize:narrow' ? 0 : 1) });
    assert.deepEqual(resizes(narrow), [{ type: 'resize', size: 'narrow' }]);

    const moved = plan({ kind: 'before', k: 0 }, { times: (w) => (w === 'resize:moved' ? 0 : 1) });
    assert.equal(resizes(moved).length, 1);
    before(moved, 'visit', 'resize');
  });

  it('always returns to portrait from landscape or narrow, and resizes in replay including game over', () => {
    for (const viewport of [PHONE_SIZES.landscape, PHONE_SIZES.narrow]) {
      assert.deepEqual(resizes(plan({ kind: 'before', k: 0 }, { viewport })), [{ type: 'resize', size: 'portrait' }]);
      assert.deepEqual(resizes(plan({ kind: 'replay', k: 2 }, { over: true, viewport })), [{ type: 'resize', size: 'portrait' }]);
      const mid = plan({ kind: 'replay', k: 0 }, { viewport, times: (w) => (w === 'resize:portrait' ? 0 : 1) });
      assert.deepEqual(resizes(mid), [{ type: 'resize', size: 'portrait' }]);
      before(mid, 'swap', 'resize');
    }
    const overOwed = plan({ kind: 'replay', k: 2 }, { over: true, times: (w) => (w === 'resize:narrow' ? 0 : 1) });
    assert.deepEqual(resizes(overOwed), [{ type: 'resize', size: 'narrow' }]);
  });
});
