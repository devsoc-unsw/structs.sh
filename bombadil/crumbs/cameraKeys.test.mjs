// cameraKeys.ts (3a.7c): what a key does to the drawings on /crumbs. The
// camera keys are = (187) in, - (189) out, 0 (48) fit, w (87) up, a (65) left,
// s (83) down and d (68) right. With the focus on drawing:i a camera key acts
// on that drawing alone ('cam:<key>'), Tab is no matter of the drawings, and
// any other key is dead there ('deadDrawing'). On any other stop, with nothing
// focused, or past the last stop a camera key is dead ('deadCamera'), but on
// Speed (where a digit chooses a speed) and off /crumbs it is no matter of the
// drawings; there any other key is none either. The number pad's + and - are
// not pressed (the contract leaves them uncovered). Every wanted effect is
// written out by hand from the contract. The last part walks a two-stage page
// by keys through focusWatch.ts and cameraWatch.ts: a key moves only the
// drawing it is on. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { CAM, CAMERA_KEY_NAMES, FOLLOWING_W, OTHER, TAB, WALK_SIZE, keyed, movedTo, view, watchNear } from './cameraTestKit.mjs';
import { F_AWAY, WRAPPED, nowhere, on, tabbed } from './keyTestKit.mjs';

const { CAMERA_KEYS, cameraKeyEffectOf, cameraKeyOf, wouldShow } = await import('./cameraKeys.ts');
const { cameraTransition } = await import('./cameraWatch.ts');
const { focusTransition, stopsOf } = await import('./focusWatch.ts');

/** cameraKeyEffectOf(code, focus) on a frozen focus is `wanted`. */
function expectEffect(code, focus, wanted, why) {
  const frozen = deepFreeze(structuredClone(focus));
  const got = cameraKeyEffectOf(code, frozen);
  assert.deepEqual(got, wanted, `cameraKeyEffectOf(${code}, ${show(focus)}) should be ${show(wanted)} because ${why}; got ${show(got)}`);
}
const cam = (drawing, key) => ({ drawing, key, words: [`cam:${key}`] });
const DEAD_DRAWING = { drawing: null, key: null, words: ['deadDrawing'] };
const DEAD_CAMERA = { drawing: null, key: null, words: ['deadCamera'] };
const OTHER_CODES = Object.entries(OTHER);

/** Every stop but a drawing, one of each kind (two slots). */
const NOT_DRAWINGS = ['goBack', 'home', 'about', 'theme', 'slot:0', 'slot:5', 'toolbar', 'slider', 'speed', 'run', 'skip', 'share', 'help'];

describe('CAMERA_KEYS and cameraKeyOf', () => {
  it('the key codes Bombadil presses', () => {
    assert.deepEqual({ ...CAMERA_KEYS }, CAM, `CAMERA_KEYS should be ${show(CAM)}; got ${show(CAMERA_KEYS)}`);
  });
  it('each camera key by its code', () => {
    for (const key of CAMERA_KEY_NAMES) {
      assert.equal(cameraKeyOf(CAM[key]), key, `cameraKeyOf(${CAM[key]}) should be ${key}; got ${show(cameraKeyOf(CAM[key]))}`);
    }
  });
  it('null for Tab and every other key', () => {
    for (const [name, code] of [['tab', TAB], ...OTHER_CODES]) {
      assert.equal(cameraKeyOf(code), null, `cameraKeyOf(${code}) (${name}) should be null; got ${show(cameraKeyOf(code))}`);
    }
  });
});

describe('cameraKeyEffectOf on a drawing', () => {
  for (const index of [0, 1]) {
    for (const byKey of [true, false]) {
      const focus = on(`drawing:${index}`, byKey);
      it(`drawing:${index}, focused ${byKey ? 'by a key' : 'by a click'}`, () => {
        for (const key of CAMERA_KEY_NAMES) expectEffect(CAM[key], focus, cam(index, key), `${key} acts on the drawing the focus is on`);
        expectEffect(TAB, focus, null, 'Tab is no matter of the drawings');
        for (const [name, code] of OTHER_CODES) expectEffect(code, focus, DEAD_DRAWING, `${name} does nothing on a drawing`);
      });
    }
  }
});

describe('cameraKeyEffectOf on every other stop', () => {
  for (const stop of NOT_DRAWINGS) {
    it(stop, () => {
      for (const byKey of [true, false]) {
        const focus = on(stop, byKey);
        const wanted = stop === 'speed' ? null : DEAD_CAMERA;
        const why = stop === 'speed' ? 'on Speed a digit chooses a speed: no matter of the drawings' : `a camera key does nothing on ${stop}`;
        for (const key of CAMERA_KEY_NAMES) expectEffect(CAM[key], focus, wanted, why);
        for (const [name, code] of [['tab', TAB], ...OTHER_CODES]) expectEffect(code, focus, null, `${name} on ${stop} is no matter of the drawings`);
      }
    });
  }
});

describe('cameraKeyEffectOf with no stop focused', () => {
  const NONE = { 'nothing focused at arrival': nowhere(null), 'nothing focused after a drawing': nowhere('drawing:0'), 'nothing focused after Skip went': nowhere('skip'), 'past the last stop': WRAPPED };
  for (const [name, focus] of Object.entries(NONE)) {
    it(name, () => {
      for (const key of CAMERA_KEY_NAMES) expectEffect(CAM[key], focus, DEAD_CAMERA, `a camera key with ${name} does nothing`);
      for (const [other, code] of [['tab', TAB], ...OTHER_CODES]) expectEffect(code, focus, null, `${other} with ${name} is no matter of the drawings`);
    });
  }
  it('away from /crumbs', () => {
    for (const [name, code] of [...CAMERA_KEY_NAMES.map((key) => [key, CAM[key]]), ['tab', TAB], ...OTHER_CODES]) {
      expectEffect(code, F_AWAY, null, `${name} off /crumbs is no matter of the drawings`);
    }
  });
});

describe('a two-stage page walked by keys: a key moves only its own drawing', () => {
  // Upset-like: two drawings, ready, slots 2 and 3 free, no run on the stages.
  const STOPS = stopsOf({ game: 'ready', free: [2, 3], drawings: 2, loaded: false });
  const SHOWN = [view(37.1641, -142.605, 1.25), view(120, -60, 1.25)];
  const walk = () => {
    let focus = deepFreeze({ status: 'nowhere', from: null });
    const cameras = [FOLLOWING_W, FOLLOWING_W].map((c) => deepFreeze(structuredClone(c)));
    const tab = () => { focus = deepFreeze(focusTransition(focus, deepFreeze(tabbed(STOPS)))); };
    /** Presses `code`; a key on a drawing goes to its camera from where the state before showed it. */
    const press = (code) => {
      const effect = cameraKeyEffectOf(code, focus);
      if (effect !== null && effect.drawing !== null) {
        const d = effect.drawing;
        cameras[d] = deepFreeze(cameraTransition(cameras[d], deepFreeze(keyed(effect.key, SHOWN[d], WALK_SIZE))));
      }
      return effect;
    };
    return { focus: () => focus, cameras, tab, press };
  };

  it('= on every stop before the first drawing is dead; there it zooms in', () => {
    const page = walk();
    page.tab();
    while (page.focus().stop !== 'drawing:0') {
      const before = [...page.cameras];
      const got = page.press(CAM.zoomIn);
      assert.deepEqual(got, DEAD_CAMERA, `= on ${show(page.focus())} should be ${show(DEAD_CAMERA)}; got ${show(got)}`);
      assert.ok(page.cameras.every((c, i) => c === before[i]), `= on ${show(page.focus())} should touch no camera; got ${show(page.cameras)}`);
      page.tab();
    }
    assert.deepEqual(page.press(CAM.zoomIn), cam(0, 'zoomIn'), '= on drawing:0');
    assert.ok(watchNear(page.cameras[0], movedTo(view(-39.0859, -192.726, 1.5)), 0.01, 1e-4),
      `= on drawing:0 from ${show(SHOWN[0])}: should be moved to the measured (-39.0859, -192.726, 1.5); got ${show(page.cameras[0])}`);
    assert.deepEqual(page.cameras[1], FOLLOWING_W, `drawing:1 should still follow; got ${show(page.cameras[1])}`);
  });

  it('keys on drawing:1 leave drawing:0 as it is, and 0 brings back only drawing:1', () => {
    const page = walk();
    while (page.focus().stop !== 'drawing:0') page.tab();
    page.press(CAM.up);
    const first = page.cameras[0];
    assert.ok(watchNear(first, movedTo(view(37.1641, -102.605, 1.25))), `w on drawing:0 should move it to Y -102.605; got ${show(first)}`);
    page.tab();
    assert.deepEqual(page.focus(), on('drawing:1', true), `a Tab from drawing:0 should go to drawing:1; got ${show(page.focus())}`);
    assert.deepEqual(page.press(CAM.right), cam(1, 'right'), 'd on drawing:1');
    assert.ok(watchNear(page.cameras[1], movedTo(view(80, -60, 1.25))), `d on drawing:1 from ${show(SHOWN[1])} should be X 80; got ${show(page.cameras[1])}`);
    assert.deepEqual(page.press(OTHER.enter), DEAD_DRAWING, 'Enter on drawing:1');
    page.press(CAM.fit);
    assert.deepEqual(page.cameras[1], FOLLOWING_W, `0 on drawing:1 should bring it back to following; got ${show(page.cameras[1])}`);
    assert.equal(page.cameras[0], first, `keys on drawing:1 should leave drawing:0 the same object; got ${show(page.cameras[0])}`);
  });

  it('past the drawings: dead on the toolbar and Run, nothing on Speed', () => {
    const page = walk();
    while (page.focus().stop !== 'drawing:1') page.tab();
    const wanted = { toolbar: DEAD_CAMERA, speed: null, run: DEAD_CAMERA, help: DEAD_CAMERA };
    for (const [stop, effect] of Object.entries(wanted)) {
      while (page.focus().stop !== stop) page.tab();
      for (const key of CAMERA_KEY_NAMES) {
        const got = page.press(CAM[key]);
        assert.deepEqual(got, effect, `${key} on ${stop} should be ${show(effect)}; got ${show(got)}`);
      }
    }
    assert.ok(page.cameras.every((c) => c.status === 'following'), `no key past the drawings should move a camera; got ${show(page.cameras)}`);
  });
});

describe('wouldShow: whether a wrong move by a camera key elsewhere would show', () => {
  for (const key of CAMERA_KEY_NAMES) {
    it(key, () => {
      assert.equal(wouldShow(key, true, false), true, 'on a moved drawing it always would');
      assert.equal(wouldShow(key, false, true), key !== 'fit', 'on a fitted one at rest all but 0 would');
      assert.equal(wouldShow(key, false, false), false, 'on one the client places in a run none would');
    });
  }
});
