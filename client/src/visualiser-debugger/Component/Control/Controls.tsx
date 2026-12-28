import styles from '@/styles/Timeline.module.css';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import UndoIcon from '@mui/icons-material/Undo';
import RedoIcon from '@mui/icons-material/Redo';
import CircularProgress from '@mui/material/CircularProgress';
import { useEffect, useState, useCallback } from 'react';
import { Fade } from '@mui/material';
import { handleCompileClicked } from '@/visualiser-debugger/Store/onboardingStore';
import { useDebugger } from '@/Services/useDebugger';
import { useCompilerStatusStore } from '@/Services/debugger/compilerStatusStore';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { Button } from '@/components/Button';
import Slider from '@/components/Timeline/Slider';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import { isInitialProgramState } from '@/visualiser-debugger/Types/programState';
import {
  DEFAULT_MESSAGE_DURATION,
  useToastStateStore,
} from '@/visualiser-debugger/Store/toastStateStore';

const BUFFER_THRESHOLD = 30;

type ControlsStage =
  | 'idle'
  | 'fetchingStep'
  | 'fetchingStepThenPlay'
  | 'playRequested'
  | 'buffering';

const PLAY_TOGGLED: Partial<Record<ControlsStage, ControlsStage>> = {
  idle: 'playRequested',
  playRequested: 'idle',
  fetchingStep: 'fetchingStepThenPlay',
  fetchingStepThenPlay: 'fetchingStep',
};

const togglePlayRequest = (stage: ControlsStage): ControlsStage => PLAY_TOGGLED[stage] ?? stage;

const cancelPlayRequest = (stage: ControlsStage): ControlsStage => {
  if (stage === 'playRequested') return 'idle';
  if (stage === 'fetchingStepThenPlay') return 'fetchingStep';
  return stage;
};

const afterStepFetched = (stage: ControlsStage): ControlsStage =>
  stage === 'fetchingStepThenPlay' ? 'playRequested' : 'idle';

const Controls = ({ showConsole }: { showConsole: () => void }) => {
  const { latestProgramState } = useGlobalStore();
  const { userAnnotation, parser } = useGlobalStore().visualizer;
  const { startDebugging, requestSteps, requestNextStep } = useDebugger(showConsole);
  const { states, currentIndex, stepForward, stepBackward, jumpToState, isActive } =
    useFrontendStateStore();

  const [stage, setStage] = useState<ControlsStage>('idle');
  const isBuffering = stage === 'buffering';
  const isFetchingStep = stage === 'fetchingStep' || stage === 'fetchingStepThenPlay';
  const atLatestState = currentIndex >= states.length - 1;
  const progress = currentIndex > 0 ? Math.round((100 * currentIndex) / (states.length - 1)) : 0;

  const { setToastMessage: setMessage } = useToastStateStore();
  const compilerStatus = useCompilerStatusStore((state) => state.status);

  const buffer = useCallback(
    async (bufferSize: number) => {
      setStage('buffering');

      setMessage({
        content: 'Buffer started.',
        colorTheme: 'warning',
        durationMs: DEFAULT_MESSAGE_DURATION,
      });

      await requestSteps(bufferSize);

      setMessage({
        content: 'Buffer completed.',
        colorTheme: 'info',
        durationMs: DEFAULT_MESSAGE_DURATION,
      });

      setStage('idle');
    },
    [requestSteps, setMessage]
  );

  const fetchNextStep = async () => {
    const indexShown = () => useFrontendStateStore.getState().currentIndex;
    const requestedFrom = indexShown();
    setStage('fetchingStep');
    const gotState = await requestNextStep();
    setStage(afterStepFetched);
    // The slider may have moved while the step was on its way: then stay on the step chosen.
    if (gotState && indexShown() === requestedFrom) stepForward();
  };

  useEffect(() => {
    if (!isActive) {
      setStage(cancelPlayRequest);
    }
  }, [isActive]);

  useEffect(() => {
    if (stage !== 'playRequested') return;
    if (states.length - currentIndex < BUFFER_THRESHOLD) {
      buffer(BUFFER_THRESHOLD);
    } else {
      setMessage({
        content: 'Buffer completed.',
        colorTheme: 'info',
        durationMs: DEFAULT_MESSAGE_DURATION,
      });

      setStage('idle');
    }
  }, [stage, currentIndex, setMessage, buffer, states.length]);

  useEffect(() => {
    if (isInitialProgramState(latestProgramState)) {
      return;
    }

    if (latestProgramState && userAnnotation) {
      const newParsedState = parser.parseState(latestProgramState, userAnnotation);
      useFrontendStateStore.getState().pushOrReplaceLatestStep(latestProgramState, newParsedState);
    } else {
      let issue = 'something';
      if (!latestProgramState) {
        issue = 'latestProgramState';
      } else if (!userAnnotation) {
        issue = 'localsAnnotations';
      }
      console.error(`Unable to parse program state: ${issue} is undefined`);
    }
  }, [latestProgramState, userAnnotation, parser]);

  return (
    <div className={styles.timeline}>
      <Button
        variant="primary"
        onClick={() => {
          setStage(cancelPlayRequest);
          startDebugging();
          handleCompileClicked();
        }}
        className="Onboarding-compileButton"
      >
        Compile
      </Button>
      {compilerStatus?.state === 'loading' && (
        <span role="status" className={styles.compilerStatus}>
          Loading compiler {Math.floor((100 * compilerStatus.done) / compilerStatus.total)}%
        </span>
      )}
      <Button
        disabled={!isActive}
        onClick={() => setStage(togglePlayRequest)}
        className="Onboarding-playButton"
      >
        <span className={styles.srOnly}>{isBuffering ? 'Buffering' : 'Play'}</span>
        {isBuffering ? (
          <Fade in={isBuffering} timeout={500}>
            <CircularProgress size={24} />
          </Fade>
        ) : (
          <Fade in={!isBuffering} timeout={500}>
            <PlayArrowIcon />
          </Fade>
        )}
      </Button>

      <Button
        disabled={isFetchingStep || currentIndex <= 0}
        onClick={() => {
          stepBackward();
        }}
      >
        <span className={styles.srOnly}>Step back</span>
        <UndoIcon />
      </Button>

      <Button
        disabled={isFetchingStep || (atLatestState && (isBuffering || !isActive))}
        onClick={atLatestState ? fetchNextStep : stepForward}
      >
        <span className={styles.srOnly}>Step forward</span>
        <RedoIcon />
      </Button>
      <Slider
        max={states.length - 1}
        value={currentIndex}
        onChange={(event: Event, value: number | number[], _activeThumb: number) => {
          if (typeof value !== 'number') return;

          jumpToState(value as number);
        }}
        loading={isBuffering}
      />
      <span className={styles.progress}>{progress}%</span>
    </div>
  );
};

export default Controls;
