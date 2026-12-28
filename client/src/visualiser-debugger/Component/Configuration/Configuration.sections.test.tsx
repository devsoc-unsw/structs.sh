// @vitest-environment jsdom
import '@/test/setup';
import { beforeEach, describe, expect, test } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import {
  InspectorTabs,
  MAIN_VARIABLES,
  NODE_TYPE,
  STEPS,
  newUser,
  openTab,
  printed,
  putSteps,
  sectionHeader,
  withoutAnimations,
} from '@/test/configurePanel';
import {
  openFile,
  renderWithFiles,
  resetDebuggerAroundEachTest,
  startSession,
} from '@/test/debuggerSession';
import { useConfigSectionsStore } from '@/visualiser-debugger/Store/configSectionsStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';

resetDebuggerAroundEachTest();
withoutAnimations();
beforeEach(() => {
  useConfigSectionsStore.setState(useConfigSectionsStore.getInitialState(), true);
});

const TYPE = NODE_TYPE.typeName;
const SECTIONS = [
  { section: 'Types', own: [TYPE], others: MAIN_VARIABLES, other: 'Stack Variable' },
  { section: 'Stack Variable', own: MAIN_VARIABLES, others: [TYPE], other: 'Types' },
];
const SECTION_KEYS = SECTIONS.flatMap((row) => [
  { ...row, key: 'Enter', typed: '{Enter}' },
  { ...row, key: 'Space', typed: ' ' },
]);
const BOTH_OPEN = [TYPE, ...MAIN_VARIABLES];

/** Declares struct node and shows one step, in main, as the debugger does. */
const loadProgram = () => {
  act(() => useGlobalStore.getState().addTypeDeclaration(NODE_TYPE));
  putSteps([STEPS[0]], 0);
};

/** The panel beside the Compile button, with linked_list.c open: `struct node`, and main's two variables. */
const showPanel = () => {
  renderWithFiles({ 'linked_list.c': 'int main(void) {}' }, <InspectorTabs />);
  openFile('root/linked_list.c');
  loadProgram();
  expect(printed(), 'struct node declared, at a step in main: types and variables listed').toEqual(
    BOTH_OPEN
  );
  return newUser();
};

const visitInspect = async (user: ReturnType<typeof newUser>) => {
  await openTab(user, 'Inspect');
  expect(
    screen.queryByRole('button', { name: 'Types' }),
    'Inspect opened: the Configure panel is off the page'
  ).toBeNull();
  await openTab(user, 'Configure');
};

describe('a section of the Configure tab', () => {
  test.each(SECTIONS)('$section closes and opens on its own', async ({ section, others }) => {
    const user = showPanel();
    await user.click(sectionHeader(section));
    await waitFor(() =>
      expect(printed(), `${section} clicked, it was open: types and variables listed`).toEqual(
        others
      )
    );
    await user.click(sectionHeader(section));
    await waitFor(() =>
      expect(printed(), `${section} clicked twice: types and variables listed`).toEqual(BOTH_OPEN)
    );
  });

  test('both can be closed', async () => {
    const user = showPanel();
    await user.click(sectionHeader('Types'));
    await user.click(sectionHeader('Stack Variable'));
    await waitFor(() =>
      expect(
        printed(),
        'Types and then Stack Variable clicked: types and variables listed'
      ).toEqual([])
    );
    await user.click(sectionHeader('Types'));
    await waitFor(() =>
      expect(printed(), 'both closed, then Types clicked: types and variables listed').toEqual([
        TYPE,
      ])
    );
  });

  test.each(SECTIONS)(
    '$section stays closed when Inspect is visited',
    async ({ section, others }) => {
      const user = showPanel();
      await user.click(sectionHeader(section));
      await waitFor(() =>
        expect(printed(), `${section} closed: types and variables listed`).toEqual(others)
      );
      await visitInspect(user);
      await waitFor(() =>
        expect(
          printed(),
          `${section} closed, Inspect opened, then Configure: types and variables listed`
        ).toEqual(others)
      );
      await user.click(sectionHeader(section));
      await waitFor(() =>
        expect(
          printed(),
          `${section} closed, Inspect visited, ${section} clicked: types and variables listed`
        ).toEqual(BOTH_OPEN)
      );
      await visitInspect(user);
      await waitFor(() =>
        expect(
          printed(),
          `${section} opened again, Inspect visited once more: types and variables listed`
        ).toEqual(BOTH_OPEN)
      );
    }
  );

  test.each(SECTIONS)(
    '$section stays closed after a Compile, then a visit to Inspect',
    async ({ section, others }) => {
      const user = showPanel();
      await user.click(sectionHeader(section));
      await waitFor(() =>
        expect(printed(), `${section} closed: types and variables listed`).toEqual(others)
      );
      startSession();
      await waitFor(() =>
        expect(
          printed(),
          `${section} closed, then compiled: no types or step yet: types and variables listed`
        ).toEqual([])
      );
      loadProgram();
      await waitFor(() =>
        expect(
          printed(),
          `${section} closed, compiled, the program's first step shown: types and variables listed`
        ).toEqual(others)
      );
      await visitInspect(user);
      await waitFor(() =>
        expect(
          printed(),
          `${section} closed, compiled, stepped, Inspect visited: types and variables listed`
        ).toEqual(others)
      );
    }
  );
});

describe('a section header', () => {
  test.each(SECTION_KEYS)(
    '$section: $key toggles it once and keeps the focus',
    async ({ section, others, key, typed }) => {
      const user = showPanel();
      act(() => sectionHeader(section).focus());
      await user.keyboard(typed);
      await waitFor(() =>
        expect(
          printed(),
          `${key} pressed on the focused ${section} header, it was open: types and variables listed`
        ).toEqual(others)
      );
      expect(
        document.activeElement,
        `${key} pressed on the ${section} header: the element with the focus is still the header`
      ).toBe(sectionHeader(section));
      await user.keyboard(typed);
      await waitFor(() =>
        expect(
          printed(),
          `${key} pressed twice on the ${section} header: types and variables listed`
        ).toEqual(BOTH_OPEN)
      );
      expect(
        document.activeElement,
        `${key} pressed twice on the ${section} header: the element with the focus is the header`
      ).toBe(sectionHeader(section));
    }
  );

  test.each(SECTIONS)('$section says whether it is open', async ({ section, other }) => {
    const user = showPanel();
    const expectExpanded = (name: string, expected: 'true' | 'false', where: string) =>
      expect(
        sectionHeader(name).getAttribute('aria-expanded'),
        `${where}: aria-expanded of the ${name} header`
      ).toBe(expected);

    expectExpanded(section, 'true', 'nothing clicked yet');
    await user.click(sectionHeader(section));
    expectExpanded(section, 'false', `${section} clicked`);
    expectExpanded(other, 'true', `${section} clicked`);
    await visitInspect(user);
    expectExpanded(section, 'false', `${section} closed, Inspect visited`);
    expectExpanded(other, 'true', `${section} closed, Inspect visited`);
    await user.click(sectionHeader(section));
    expectExpanded(section, 'true', `${section} clicked again`);
  });
});
