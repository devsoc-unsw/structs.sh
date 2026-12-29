import { useMemo, useRef } from 'react';
import { useGlobalStore } from '../Store/globalStateStore';
import { useFrontendStateStore } from '../Store/frontendStateStore';
import { INITIAL_GRAPH } from '../Types/frontendType';

const VisualizerMain: React.FC = () => {
  const {
    visComponent: VisComponent,
    parser,
    userAnnotation,
  } = useGlobalStore((state) => state.visualizer);
  const currentIndex = useFrontendStateStore((store) => store.currentIndex);
  const currentProgramState = useFrontendStateStore((store) => store.getCurrentStep().programState);
  const currFrontendState = useMemo(
    () =>
      currentIndex === -1 ? INITIAL_GRAPH : parser.parseState(currentProgramState, userAnnotation),
    [currentIndex, currentProgramState, parser, userAnnotation]
  );

  const visualizerRef = useRef(null);
  const uiState = useGlobalStore((state) => state.uiState);

  return (
    <div
      className="visualizer"
      ref={visualizerRef}
      style={{ overflow: 'hidden', height: '100%', width: '100%' }}
    >
      <VisComponent graphState={currFrontendState} dimension={uiState.visualizerDimension} />
    </div>
  );
};

export default VisualizerMain;
