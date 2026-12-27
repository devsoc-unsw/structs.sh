// focusRing.ts (3a.7a): whether an element's computed style draws a focus ring
// a player can see. A button's is a solid outline; a drawing's is an inset
// shadow, as its frame clips anything outside it, the outline too. The styles
// are the ones Chromium computes for the client's own rules.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const { drawsRing } = await import('./focusRing.ts');

const BLUE = 'rgb(111, 163, 216)';
const style = (over = {}) => ({ outlineStyle: 'solid', outlineWidth: '3px', outlineColor: BLUE, boxShadow: 'none', ...over });
const INSET = `${BLUE} 0px 0px 0px 3px inset`;

describe('drawsRing: an outline', () => {
  it('shows when solid, 3px or wider and in a colour', () => {
    assert.equal(drawsRing(style(), 'outline'), true);
    assert.equal(drawsRing(style({ outlineWidth: '4px' }), 'outline'), true);
    assert.equal(drawsRing(style({ outlineColor: 'rgba(111, 163, 216, 0.5)' }), 'outline'), true);
  });
  it('does not when missing, thin or clear, whatever shadow there is', () => {
    for (const over of [{ outlineStyle: 'none' }, { outlineStyle: 'dotted' }, { outlineWidth: '2px' }, { outlineColor: 'rgba(0, 0, 0, 0)' }, { outlineColor: 'transparent' }]) {
      assert.equal(drawsRing(style({ boxShadow: INSET, ...over }), 'outline'), false, JSON.stringify(over));
    }
  });
});

describe('drawsRing: an inset shadow', () => {
  it('is not clear when only its last colour part is 0', () => {
    assert.equal(drawsRing(style({ boxShadow: 'rgb(255, 200, 0) 0px 0px 0px 3px inset' }), 'inset'), true);
    assert.equal(drawsRing(style({ boxShadow: 'color(srgb 0.4 0.6 0 / 0.5) 0px 0px 0px 3px inset' }), 'inset'), true);
  });
  it('shows when inset, spread 3px or more and in a colour, also among other shadows', () => {
    assert.equal(drawsRing(style({ outlineStyle: 'none', boxShadow: INSET }), 'inset'), true);
    assert.equal(drawsRing(style({ boxShadow: `rgba(0, 0, 0, 0.25) 0px 4px 0px 0px, ${INSET}` }), 'inset'), true);
  });
  it('does not when missing, outside, thin, moved, blurred or clear, whatever outline there is', () => {
    for (const boxShadow of ['none', `${BLUE} 0px 0px 0px 3px`, `${BLUE} 0px 0px 0px 1px inset`, 'rgba(0, 0, 0, 0) 0px 0px 0px 3px inset', `${BLUE} 0px 0px 0px 3px, ${BLUE} 0px 0px 0px 0px inset`,
      `${BLUE} 5px 0px 0px 3px inset`, `${BLUE} 0px -5px 0px 3px inset`, `${BLUE} 0px 0px 100px 3px inset`, 'color(srgb 0 0 0 / 0) 0px 0px 0px 3px inset']) {
      assert.equal(drawsRing(style({ boxShadow }), 'inset'), false, boxShadow);
    }
  });
});
