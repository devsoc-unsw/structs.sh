import React from 'react';
import { motion } from 'framer-motion';
import { DrawableComponentBase, EdgeProp } from './drawable';
import { edgeRoute, roundedPath } from './edgeRoute';
import HoverContent from '../../Util/hoverDebugger';

const animations = {
  enter: {
    initialPosition: (x: number, y: number) => ({
      x,
      y,
      opacity: 0,
      transition: { duration: 1.5 },
    }),
  },
  exit: { opacity: 0, transition: { duration: 0.75 } },
  animate: {
    positionChange: (x: number, y: number) => ({
      x,
      y,
      opacity: 1,
      transition: { duration: 1.5 },
    }),
  },
};

const ArrowMarker = ({ id, color }: { id: string; color: string }) => (
  <motion.marker
    id={id}
    markerWidth="2.67"
    markerHeight="2.67"
    refX="0"
    refY="1"
    orient="auto"
    markerUnits="strokeWidth"
  >
    <path d="M0,0 L0,2 L3,1 z" fill={color} />
  </motion.marker>
);

/** How round the corners of an arrow going back are. */
const CORNER_RADIUS = 25;

type DrawableEdgeComponent = DrawableComponentBase<EdgeProp>;
const Edge: DrawableEdgeComponent = ({ entity: edge, from, to }: EdgeProp, ref) => {
  const markerId = `arrow-${edge.uid}`;
  const { kind, points } = edgeRoute(
    { x: from.x.val, y: from.y.val },
    { x: to.x.val, y: to.y.val }
  );
  const start = points[0];
  const end = points[points.length - 1];

  return (
    <motion.g
      ref={ref}
      x={start.x}
      y={start.y}
      initial={animations.enter.initialPosition(start.x, start.y)}
      exit={animations.exit}
      animate={animations.animate.positionChange(start.x, start.y)}
    >
      <defs>
        <ArrowMarker id={markerId} color="#DE3163" />
      </defs>
      {kind === 'straight' ? (
        <line
          x1={0}
          y1={0}
          x2={end.x - start.x}
          y2={end.y - start.y}
          stroke="#DE3163"
          strokeWidth={6}
          markerEnd={`url(#${markerId})`}
        />
      ) : (
        <path
          d={roundedPath(points, CORNER_RADIUS)}
          fill="none"
          stroke="#DE3163"
          strokeWidth={6}
          markerEnd={`url(#${markerId})`}
        />
      )}
      <HoverContent isVisible={false} obj={{ ...edge, toPos: to, fromPos: from }} size={75} />
    </motion.g>
  );
};

Edge.displayName = 'Edge';
export default React.forwardRef(Edge);
