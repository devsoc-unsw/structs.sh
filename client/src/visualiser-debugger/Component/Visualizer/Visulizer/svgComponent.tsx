import { PanInfo, motion } from 'framer-motion';
import React, { useCallback, useEffect, useRef, useState, useReducer } from 'react';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import { Coord } from '../../../Types/geometryType';
import { useTheme } from '../../../Contexts/ThemeContexts';
import { transition } from './viewState';

interface SvgComponentProps {
  centerCoord: Coord;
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

const SvgComponent: React.FC<SvgComponentProps> = ({ children, centerCoord: centerCoordProp }) => {
  const [view, dispatch] = useReducer(transition, { status: 'locked' });
  const isLocked = view.status === 'locked';
  const centerCoord = isLocked ? centerCoordProp : view.center;
  const scalePercentage = isLocked ? 100 : view.scale;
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

  const width = (Math.max(pane.width, 500) * 2) / (scalePercentage / 100);
  const height = (Math.max(pane.height, 500) * 2) / (scalePercentage / 100);
  const viewBox = [centerCoord.x - width / 2, centerCoord.y - height / 2, width, height].join(' ');

  const isSvgInteractive = (event: MouseEvent | TouchEvent | PointerEvent) => {
    if (isLocked) return false;
    if (!svgRef.current) return false;
    // Get the bounding rectangle of the SVG container
    const svgRect = svgRef.current.getBoundingClientRect();

    let clientX: number = 0;
    let clientY: number = 0;
    if (event instanceof MouseEvent) {
      clientX = event.clientX;
      clientY = event.clientY;
    } else if (event instanceof TouchEvent && event.touches.length > 0) {
      clientX = event.touches[0].clientX;
      clientY = event.touches[0].clientY;
    } else if (window.PointerEvent && event instanceof PointerEvent) {
      clientX = event.clientX;
      clientY = event.clientY;
    } else {
      return false;
    }

    if (
      clientX < svgRect.left ||
      clientX > svgRect.right ||
      clientY < svgRect.top ||
      clientY > svgRect.bottom
    ) {
      return false;
    }

    return true;
  };
  const handleDrag = (event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    event.preventDefault();
    if (!isSvgInteractive(event)) return;

    dispatch({ type: 'pan', delta: info.delta });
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
          onDrag={(event, info) => handleDrag(event, info)}
          onWheel={handleWheel}
        >
          {children}
        </motion.svg>

        {/* Tooltip and lock icon placed on the top right within the SVG */}
        <div style={{ position: 'absolute', top: '10px', right: '10px' }}>
          <Tooltip title={isLocked ? 'Unlock Visualizer View' : 'Lock Visualizer View'}>
            <IconButton
              style={{ color: darkMode ? 'white' : 'black' }}
              onClick={() => dispatch({ type: 'toggle', center: centerCoordProp })}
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
