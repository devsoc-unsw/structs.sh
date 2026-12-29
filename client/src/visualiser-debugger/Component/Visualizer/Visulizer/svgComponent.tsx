import { PanInfo, motion } from 'framer-motion';
import React, { useCallback, useEffect, useMemo, useRef, useState, useReducer } from 'react';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import { useTheme } from '../../../Contexts/ThemeContexts';
import { transition, viewSize } from './viewState';
import { homeView, type DrawnNode } from './homeView';

interface SvgComponentProps {
  nodes: readonly DrawnNode[];
  children: React.ReactNode;
}

const ScaleBar = ({ scalePercentage }: { scalePercentage: number }) => (
  <div
    style={{
      position: 'absolute',
      bottom: '10px',
      right: '15px',
      background: 'var(--bg-primary)',
      padding: '5px',
      borderRadius: '5px',
    }}
  >
    <div style={{ fontSize: '12px', textAlign: 'center' }}>{`${Math.round(scalePercentage)}%`}</div>
  </div>
);

const SvgComponent: React.FC<SvgComponentProps> = ({ children, nodes }) => {
  const [view, dispatch] = useReducer(transition, { status: 'locked' });
  const isLocked = view.status === 'locked';
  const svgRef = useRef<SVGSVGElement | null>(null);

  const { darkMode } = useTheme();

  const [pane, setPane] = useState({ width: 1600, height: 800 });
  const measurePane = useCallback(() => {
    if (!svgRef.current) return;
    const { width, height } = svgRef.current.getBoundingClientRect();
    setPane((last) => (last.width === width && last.height === height ? last : { width, height }));
  }, []);
  useEffect(() => {
    // The SVG fills this content box. Observe the HTML pane so rapid layout
    // changes during startup are independent of the animated SVG geometry.
    const container = svgRef.current?.parentElement;
    if (!container) return undefined;
    const observer = new ResizeObserver(measurePane);
    observer.observe(container);
    return () => observer.disconnect();
  }, [measurePane]);

  // Locked, the view shows the whole drawing; unlocking keeps what it shows.
  const home = useMemo(() => homeView(nodes, pane), [nodes, pane]);
  const { center: centerCoord, scale: scalePercentage } = isLocked ? home : view;
  const { width, height } = viewSize(pane, scalePercentage);
  const viewBox = [centerCoord.x - width / 2, centerCoord.y - height / 2, width, height].join(' ');

  const handleDrag = (event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    event.preventDefault();
    dispatch({ type: 'pan', delta: info.delta, pane });
  };
  // framer-motion drops the last frame's move on release; it arrives only in the drag end's delta.
  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    dispatch({ type: 'pan', delta: info.delta, pane });
  };

  const handleWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    if (event.deltaY === 0) return;
    dispatch({ type: 'zoom', direction: event.deltaY < 0 ? 'in' : 'out' });
  };

  const flexContainerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    height: '100%',
    width: '100%',
  };

  const svgContainerStyle: React.CSSProperties = {
    position: 'relative',
    flexGrow: 1,
    border: '3px solid #ccc',
    borderRadius: '4px',
    backgroundClip: 'padding-box',
    height: '100%',
    width: '100%',
    margin: '5px',
    padding: '5px',
    overflow: 'hidden',
  };

  return (
    <div style={flexContainerStyle}>
      <div style={svgContainerStyle}>
        <motion.svg
          ref={svgRef}
          initial={false}
          overflow="hidden"
          height="100%"
          width="100%"
          animate={{ viewBox, cursor: isLocked ? 'not-allowed' : 'grab' }}
          transition={{ viewBox: { duration: isLocked ? 1.25 : 0 }, cursor: { duration: 0 } }}
          // An observer callback can be lost when the page is paused and captured,
          // as Bombadil does. Without this the drawing would keep the old size.
          onAnimationComplete={measurePane}
          drag
          dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
          dragMomentum={false}
          dragElastic={0}
          onDrag={handleDrag}
          onDragEnd={handleDragEnd}
          onWheel={handleWheel}
        >
          {children}
        </motion.svg>

        {/* Tooltip and lock icon placed on the top right within the SVG */}
        <div style={{ position: 'absolute', top: '10px', right: '10px' }}>
          <Tooltip title={isLocked ? 'Unlock Visualizer View' : 'Lock Visualizer View'}>
            <IconButton
              style={{ color: darkMode ? 'white' : 'black' }}
              onClick={() => dispatch({ type: 'toggle', home })}
            >
              {isLocked ? <LockIcon /> : <LockOpenIcon />}
            </IconButton>
          </Tooltip>
        </div>
        <ScaleBar scalePercentage={scalePercentage} />
      </div>
    </div>
  );
};

export default SvgComponent;
