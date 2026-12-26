import { describe, expect, it } from 'vitest';
import { transition, type MobilePane } from './mobilePane';

describe('mobile debugger panes', () => {
  it('selects each pane without changing the previous selection', () => {
    let state: MobilePane = { status: 'files' };
    const panes = ['variables', 'diagram', 'code', 'files'] as const;
    panes.forEach((pane) => {
      const previous: MobilePane = Object.freeze(state);
      state = transition(previous, { type: 'select', pane });
      expect(state, `selecting ${pane} from ${previous.status} should show ${pane}`).toEqual({
        status: pane,
      });
    });
  });

  it('shows Code every time a file opens, including after returning to Files', () => {
    const files = Object.freeze({ status: 'files' } as const);
    const code = transition(files, { type: 'openFile' });
    expect(code, 'opening a file should reveal its source').toEqual({ status: 'code' });

    const back = transition(code, { type: 'select', pane: 'files' });
    expect(
      transition(Object.freeze(back), { type: 'openFile' }),
      'reopening should reveal Code'
    ).toEqual({ status: 'code' });
  });
});
