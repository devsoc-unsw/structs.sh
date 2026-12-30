// onboardingStore
import { ACTIONS, EventData, EVENTS, STATUS, Step } from 'react-joyride';
import create from 'zustand';

const OPEN_ROOT_DIR_STEP = 7;
const OPEN_FILE_STEP = 9;
const PRESS_COMPILE_STEP = 11;

export const onboardingSteps: Step[] = [
  // step 1
  {
    content:
      'This is Structs.sh, a student-developed project that aims to push the limits of algorithm visualisation!',
    placement: 'center',
    target: 'body',
    title: 'Welcome to Structs.sh',
  },
  // step 2
  {
    content:
      'You can access this onboarding at any time if you ever get stuck. Additionally, you can also use the dropdown menu for any specific feature. Please press skip if you wish to end the onboarding process early',
    placement: 'auto',
    target: '.onboardingButton',
    title: 'The Onboarding Menu',
    spotlightPadding: 0,
  },
  // step 3
  {
    content: 'This is the workspace feature, where you can store your code in different C files.',
    target: '.Onboarding-workspace',
    placement: 'right',
    spotlightPadding: 0,
    title: 'Sidebar',
  },
  // step 4
  {
    content: 'You can click this + button to create a new file.',
    placement: 'right',
    target: '.Onboarding-fileButton',
    title: 'File Creation',
    spotlightPadding: 0,
  },
  // step 5
  {
    content: 'You can click this folder button to create a new folder.',
    placement: 'right',
    target: '.Onboarding-folderButton',
    title: 'Folder Creation',
    spotlightPadding: 0,
  },
  // step 6
  {
    content:
      'You can click this - button to delete the last file or folder that you interacted with',
    placement: 'right',
    target: '.Onboarding-deleteButton',
    title: 'Deleting Files and Folders',
    spotlightPadding: 0,
  },
  // step 7
  {
    content: 'You can see any files or folders you have created by opening the root directory.',
    placement: 'right',
    target: '.Onboarding-rootContent',
    title: 'The Root Directory',
    spotlightPadding: 0,
  },
  // step 8
  {
    content:
      'Lets open a file for demonstration purposes. Please start by opening the root directory.',
    placement: 'right',
    target: '.Onboarding-rootContent',
    title: 'Opening the Root Directory',
    spotlightPadding: 0,
    overlayClickAction: false,
    buttons: [],
  },
  // step 9
  {
    content:
      'Any files created will be placed in the most recently opened folder, defaulting to the root directory.',
    placement: 'right',
    target: '.Onboarding-rootContent',
    title: 'Root Directory Content',
    spotlightPadding: 0,
  },
  // step 10
  {
    content: 'Please open any file.',
    placement: 'right',
    target: '.Onboarding-sidebar',
    title: 'Opening a file',
    spotlightPadding: 0,
    overlayClickAction: false,
    buttons: [],
  },
  // step 11
  {
    content:
      'This is where we visualise our code. You can write and edit like any code editor you would be familiar with.',
    placement: 'right',
    target: '.Onboarding-codeEditor',
    title: 'The Code Editor',
    spotlightPadding: 0,
  },
  // step 12
  {
    content:
      'After you are finished writing your code, you can compile by pressing this button. Why not give it a press?',
    placement: 'top',
    target: '.Onboarding-compileButton',
    title: 'Compiling the Code',
    spotlightPadding: 0,
    overlayClickAction: false,
    buttons: [],
  },
  // step 13
  {
    content: 'This is the annotations, where you see the result of your compilation.',
    placement: 'left',
    target: '.Onboarding-inspectionMenu',
    title: 'Compilation Results',
    spotlightPadding: 0,
  },
  // step 14
  {
    content:
      'The configure menu will show a list of any types and stack variables created by your code execution.',
    placement: 'right',
    target: '.Onboarding-configureMenu',
    title: 'Configure Menu',
    spotlightPadding: 0,
  },
  // step 15
  {
    content: 'Finally, we can visualise the contents of our code in this box here.',
    placement: 'left',
    target: '.Onboarding-visualiserBox',
    title: 'Visualising the Code',
    spotlightPadding: 0,
  },
  // step 16
  {
    content:
      'To visualise the code, press this button to buffer the visualisation states. Use the buttons and sliders to then proceed between each visualisation state.',
    placement: 'right',
    target: '.Onboarding-playButton',
    title: 'How to Visualise the Code',
    spotlightPadding: 0,
  },
  // step 17
  {
    content:
      'As you run the code to visualise, the configure menu will also update with any types or variables added.',
    placement: 'right',
    target: '.Onboarding-configureMenu',
    title: 'Configure Menu Updates',
    spotlightPadding: 0,
  },
  // step 18
  {
    content:
      'And now we are the end of the onboarding. Thank you and we hope that you will enjoy what Structs.sh has to offer. If you have any feedback, please send forward to any members of the Structs subcommittee.',
    placement: 'center',
    target: 'body',
    title: 'Enjoy Structs.sh!',
  },
];

type Tour = { status: 'idle' } | { status: 'running'; stepIndex: number };

type TourEvent =
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'move'; from: number; direction: 1 | -1 }
  | { type: 'openRoot' }
  | { type: 'openFile' }
  | { type: 'compile' };

export function tourTransition(state: Tour, event: TourEvent): Tour {
  const move = (from: number, direction = 1): Tour => {
    if (state.status !== 'running' || state.stepIndex !== from) return state;
    const stepIndex = Math.max(0, from + direction);
    return stepIndex < onboardingSteps.length
      ? { status: 'running', stepIndex }
      : { status: 'idle' };
  };
  switch (event.type) {
    case 'start':
      return { status: 'running', stepIndex: 0 };
    case 'end':
      return { status: 'idle' };
    case 'move':
      return move(event.from, event.direction);
    case 'openRoot':
      return move(OPEN_ROOT_DIR_STEP);
    case 'openFile':
      return move(OPEN_FILE_STEP);
    case 'compile':
      return move(PRESS_COMPILE_STEP);
    default:
      return event satisfies never;
  }
}

interface State {
  tour: Tour;
  dispatch: (event: TourEvent) => void;
}

const initialiseOnboarding = () => {
  const data = localStorage.getItem('Onboarding');
  if (data) {
    return false;
  }
  try {
    localStorage.setItem('Onboarding', 'already done lmao');
  } catch (error) {
    console.warn('Could not save the onboarding state to localStorage:', error);
  }
  return true;
};

export const onboardingStore = create<State>((set) => ({
  tour: initialiseOnboarding() ? { status: 'running', stepIndex: 0 } : { status: 'idle' },
  dispatch: (event) => set((state) => ({ tour: tourTransition(state.tour, event) })),
}));

export const handleJoyrideCallback = ({ action, index, status, type }: EventData) => {
  const { dispatch } = onboardingStore.getState();
  // Joyride keeps its last action until the next start, so only a step's own
  // STEP_AFTER may read CLOSE (the X, Escape or the overlay) as ending the tour.
  const closed = type === EVENTS.STEP_AFTER && action === ACTIONS.CLOSE;
  if (status === STATUS.FINISHED || status === STATUS.SKIPPED || closed) {
    dispatch({ type: 'end' });
  } else if (type === EVENTS.STEP_AFTER || type === EVENTS.TARGET_NOT_FOUND) {
    dispatch({ type: 'move', from: index, direction: action === ACTIONS.PREV ? -1 : 1 });
  }
};

/** During this task the root click means open, even if the tree is already expanded. */
export const advanceRootPrompt = () => {
  const { tour, dispatch } = onboardingStore.getState();
  if (tour.status !== 'running' || tour.stepIndex !== OPEN_ROOT_DIR_STEP) return false;
  dispatch({ type: 'openRoot' });
  return true;
};

export const handleCompileClicked = () => onboardingStore.getState().dispatch({ type: 'compile' });
