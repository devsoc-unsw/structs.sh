// @vitest-environment jsdom
import '@/test/setup';
import { describe, expect, test } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import {
  InspectorTabs,
  MAIN_VARIABLES,
  PREPEND_VARIABLES,
  STEPS,
  chooseRole,
  newUser,
  printed,
  putSteps,
  roleOf,
  showStep,
  withoutAnimations,
} from '@/test/configurePanel';
import {
  clickCompile,
  fire,
  openFile,
  renderWithFiles,
  resetDebuggerAroundEachTest,
  startSession,
} from '@/test/debuggerSession';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';

resetDebuggerAroundEachTest();
withoutAnimations();

const LOADED = '4 steps of linked_list.c loaded (main, prepend, main, prepend)';

/** The panel with the four steps loaded, at the step with this index. No types are declared. */
const showPanelAt = (index: number) => {
  putSteps(STEPS, index);
  render(<InspectorTabs />);
};

describe('Stack Variable lists the variables of the step shown', () => {
  test.each([
    { index: 0, step: 'step 0, in main', expected: MAIN_VARIABLES },
    { index: 1, step: 'step 1, in prepend', expected: PREPEND_VARIABLES },
    { index: 2, step: 'step 2, back in main', expected: MAIN_VARIABLES },
    { index: 3, step: 'step 3, the latest, in prepend', expected: PREPEND_VARIABLES },
  ])('at $step', ({ index, step, expected }) => {
    showPanelAt(index);
    expect(printed(), `${LOADED}, showing ${step}: variables listed`).toEqual(expected);
  });

  test('follows the timeline back, forward and across a jump', () => {
    showPanelAt(3);
    showStep(2);
    expect(printed(), `${LOADED}, from step 3 back to step 2, in main: variables listed`).toEqual(
      MAIN_VARIABLES
    );
    showStep(3);
    expect(printed(), `${LOADED}, forward to step 3 again, in prepend: variables listed`).toEqual(
      PREPEND_VARIABLES
    );
    showStep(0);
    expect(printed(), `${LOADED}, jumped from step 3 to step 0, in main: variables listed`).toEqual(
      MAIN_VARIABLES
    );
    showStep(1);
    expect(printed(), `${LOADED}, forward to step 1, in prepend: variables listed`).toEqual(
      PREPEND_VARIABLES
    );
  });

  test('keeps the order the step gives its variables', () => {
    const [main] = STEPS;
    const { list, done } = main.variables;
    putSteps([{ ...main, variables: { done, list } }, STEPS[1]], 0);
    render(<InspectorTabs />);
    expect(printed(), 'at step 0 of 2, which gives done before list: variables listed').toEqual([
      'int done',
      'struct node * list',
    ]);
  });
});

describe('Stack Variable in a session started with Compile', () => {
  const startWithSteps = () => {
    renderWithFiles({ 'linked_list.c': 'int main(void) {}' }, <InspectorTabs />);
    openFile('root/linked_list.c');
    startSession();
    STEPS.forEach((step) => fire((events) => events.state(step)));
    const loaded = useFrontendStateStore.getState().states.length;
    expect(loaded, 'test setup: steps on the timeline after the debugger sent 4').toBe(4);
  };

  test('lists nothing before any step arrives, then lists step 0 once Play loads steps on a fresh session', () => {
    renderWithFiles({ 'linked_list.c': 'int main(void) {}' }, <InspectorTabs />);
    openFile('root/linked_list.c');
    startSession();
    expect(printed(), 'compiled, no steps sent yet: variables listed').toEqual([]);
    STEPS.forEach((step) => fire((events) => events.state(step)));
    expect(
      printed(),
      'compiled, then the debugger sent 4 steps on a fresh session: step 0 is shown and its variables listed'
    ).toEqual(MAIN_VARIABLES);
  });

  test('lists nothing after another Compile', () => {
    startWithSteps();
    showStep(0);
    expect(
      printed(),
      'compiled, 4 steps loaded, showing step 0, in main: variables listed'
    ).toEqual(MAIN_VARIABLES);
    clickCompile();
    expect(printed(), 'Compile clicked again while step 0 was shown: variables listed').toEqual([]);
    fire((events) => events.sessionStarted());
    expect(printed(), 'the second session started, no step of it shown: variables listed').toEqual(
      []
    );
  });
});

describe('a role chosen for a variable', () => {
  test.each([
    { variable: 'struct node * list', before: 'Linked List Node', chosen: 'Not Visualized' },
    { variable: 'int done', before: 'Not Visualized', chosen: 'Linked List Node' },
  ])('holds for $variable at every step that has it', async ({ variable, before, chosen }) => {
    const user = newUser();
    showPanelAt(0);
    const start = `${LOADED}, at step 0, in main`;
    expect(roleOf(variable), `${start}: role of \`${variable}\` before any choice`).toBe(before);

    await chooseRole(user, variable, chosen);
    const after = `${start}, "${chosen}" chosen for \`${variable}\``;
    await waitFor(() => expect(roleOf(variable), `${after}: its role`).toBe(chosen));

    showStep(1);
    expect(printed(), `${after}, forward to step 1, in prepend: variables listed`).toEqual(
      PREPEND_VARIABLES
    );
    showStep(2);
    expect(roleOf(variable), `${after}, on to step 2, in main again: its role`).toBe(chosen);
    showStep(0);
    expect(roleOf(variable), `${after}, back to step 0: its role`).toBe(chosen);
  });
});
