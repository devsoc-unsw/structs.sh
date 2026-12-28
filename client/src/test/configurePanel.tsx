// Test helper: the debugger's Configure tab beside an Inspect tab, driven as a user does, and steps of
// e2e/programs/linked_list.c for it to show.
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MotionGlobalConfig } from 'framer-motion';
import { afterAll, beforeAll } from 'vitest';
import { Tab, Tabs } from '@/components/Tabs';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import Configuration from '@/visualiser-debugger/Component/Configuration/Configuration';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import type { ProgramState, Stack } from '@/visualiser-debugger/Types/programState';

export const NODE_TYPE: TypeDeclaration = {
  typeName: 'struct node',
  fields: [
    { name: 'value', typeName: 'int' },
    { name: 'next', typeName: 'struct node *' },
  ],
};

const stepOf = (lineNumber: number, inFunction: string, variables: Stack): ProgramState => ({
  location: { fileName: 'linked_list.c', lineText: '', lineNumber, function: inFunction },
  variables,
  heap: {},
});
const inMain = (lineNumber: number) =>
  stepOf(lineNumber, 'main', {
    list: { addr: '0x100', typeName: 'struct node *', value: '0x0' },
    done: { addr: '0x104', typeName: 'int', value: 0 },
  });
const inPrepend = (lineNumber: number) =>
  stepOf(lineNumber, 'prepend', {
    head: { addr: '0x80', typeName: 'struct node *', value: '0x0' },
    value: { addr: '0x84', typeName: 'int', value: 3 },
    n: { addr: '0x88', typeName: 'struct node *', value: '0x0' },
  });

/** linked_list.c's steps from main into prepend, back, and into prepend again: the latest is in prepend. */
export const STEPS = [inMain(17), inPrepend(9), inMain(18), inPrepend(9)];
export const MAIN_VARIABLES = ['struct node * list', 'int done'];
export const PREPEND_VARIABLES = ['struct node * head', 'int value', 'struct node * n'];

/** Call once at the top of a test file: sections and dropdowns open and close at once. */
export const withoutAnimations = () => {
  beforeAll(() => {
    MotionGlobalConfig.skipAnimations = true;
  });
  afterAll(() => {
    MotionGlobalConfig.skipAnimations = false;
  });
};

/** The timeline holds `steps`, the last one the latest fetched, and shows the one at `index` (-1: none). */
export const putSteps = (steps: ProgramState[], index: number) =>
  act(() => {
    const states = steps.map((programState) => ({ programState, frontendState: undefined }));
    useFrontendStateStore.setState({ states, currentIndex: index });
    useGlobalStore.setState({ latestProgramState: steps[steps.length - 1] });
  });

export const showStep = (index: number) =>
  act(() => {
    useFrontendStateStore.setState({ currentIndex: index });
  });

export const InspectorTabs = () => (
  <Tabs>
    <Tab label="Configure">
      <Configuration />
    </Tab>
    <Tab label="Inspect">
      <p>the Inspect panel</p>
    </Tab>
  </Tabs>
);

export const newUser = () => userEvent.setup({ pointerEventsCheck: 0 });
type User = ReturnType<typeof newUser>;

export const openTab = (user: User, name: 'Configure' | 'Inspect') =>
  user.click(screen.getByRole('tab', { name }));

export const sectionHeader = (name: string) => screen.getByRole('button', { name });

/** The types and `type name` variables the panel prints, from top to bottom. */
export const printed = () =>
  Array.from(document.querySelectorAll('pre'), (pre) =>
    (pre.textContent ?? '').replace(/\s+/g, ' ').trim()
  );

const ROLE = /^(Linked List Node|Not Visualized)$/;

/** The role buttons beside the variable printed as `label`: its role, then the choices while they are open. */
const roleButtons = (label: string) => {
  const name = Array.from(document.querySelectorAll('pre')).find(
    (pre) => pre.textContent?.trim() === label
  );
  if (!name) throw new Error(`no \`${label}\` in the panel, which prints: ${printed().join(', ')}`);
  let row: HTMLElement = name;
  while (row.parentElement?.querySelectorAll('pre').length === 1) row = row.parentElement;
  return within(row).getAllByRole('button', { name: ROLE });
};

export const roleOf = (label: string) => roleButtons(label)[0].textContent;

export const chooseRole = async (user: User, label: string, role: string) => {
  await user.click(roleButtons(label)[0]);
  const choice = roleButtons(label)
    .slice(1)
    .find((button) => button.textContent === role);
  if (!choice) throw new Error(`\`${label}\` offers no role "${role}" once its roles are opened`);
  await user.click(choice);
};
