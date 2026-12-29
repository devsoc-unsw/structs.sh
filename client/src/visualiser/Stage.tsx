import {
  CSSProperties,
  KeyboardEvent,
  PointerEvent,
  ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
} from 'react';
import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { unionBounds } from '@/visualiser-src/common/bounds';
import { CanvasTarget, DEFAULT_CANVAS_TARGET } from '@/visualiser-src/common/canvasTarget';
import { FitMode, insetOf, ViewTransition, visibleBounds } from './stageBounds';
import { stageCameraReducer } from './stageCamera';
import { useSnapshot } from './useVisualiser';
import styles from './Stage.module.css';

export interface StageView {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  scale: number;
}

interface StageProps {
  label: string;
  className?: string;
  style?: CSSProperties;
  children?: (view: StageView) => ReactNode;
  /** The elements this stage's session draws into. */
  target?: CanvasTarget;
  /** The smallest scale fitting draws at: a bigger drawing is panned to follow the step's focus. */
  minScale?: number;
}

/** Where a playing run is heading: the drawing's upcoming bounds and the part the step works on. */
type Ahead = { status: 'running'; bounds: DrawingBounds | null; focus: DrawingBounds | null };

/** A complete run: no step is to come, so it is fitted to what is drawn. */
type Finished = { status: 'finished' };

const idOf = (selector: string) => selector.replace(/^#/, '');

const Stage = ({
  label,
  className,
  style,
  children,
  target = DEFAULT_CANVAS_TARGET,
  minScale,
}: StageProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [camera, dispatchCamera] = useReducer(stageCameraReducer, { status: 'unfitted' });

  const layoutVersion = useSnapshot((s) => s.layoutVersion);
  const complete = useSnapshot((s) => s.playback === 'complete');
  const step = useSnapshot((s) => s.step);
  const targetBounds = useSnapshot((s) => s.bounds);
  const focus = useSnapshot((s) => s.focus);
  const now: Ahead | Finished = complete
    ? { status: 'finished' }
    : { status: 'running', bounds: targetBounds, focus };
  const latestRef = useRef({ run: now });
  latestRef.current = { run: now };
  const prevStep = useRef(step);

  const zoomFromCentre = useCallback((factor: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    dispatchCamera({
      type: 'zoom-around',
      factor,
      cx: rect.width / 2,
      cy: rect.height / 2,
      transition: 'smooth',
    });
  }, []);

  const dispatchFit = useCallback(
    (
      type: 'reset-fit' | 'auto-fit' | 'manual-fit',
      mode: FitMode = 'always',
      transition: ViewTransition = 'smooth',
      run: Ahead | Finished | null = null
    ) => {
      const svg = svgRef.current;
      const container = containerRef.current;
      if (!svg || !container) return;
      const ahead = run?.status === 'running' ? run : null;
      const box = unionBounds(visibleBounds(svg), ahead?.bounds ?? null);
      const { width, height } = container.getBoundingClientRect();
      dispatchCamera({
        type,
        box,
        viewport: { width, height },
        options: {
          mode,
          transition,
          insetTop: insetOf(container, 'top'),
          insetRight: insetOf(container, 'right'),
          minScale,
          focus: ahead?.focus,
        },
      });
    },
    [minScale]
  );

  useLayoutEffect(() => {
    prevStep.current = 0;
    dispatchFit('reset-fit', 'always', 'instant', latestRef.current.run);
  }, [layoutVersion, dispatchFit]);

  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() =>
        dispatchFit('auto-fit', 'always', 'instant', latestRef.current.run)
      );
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [layoutVersion, dispatchFit]);

  useLayoutEffect(() => {
    const jumped = Math.abs(step - prevStep.current) > 1;
    prevStep.current = step;
    if (camera.status === 'manual' || camera.status === 'dragging') return;
    dispatchFit(
      'auto-fit',
      complete ? 'always' : 'if-overflowing',
      jumped ? 'instant' : 'smooth',
      complete ? { status: 'finished' } : { status: 'running', bounds: targetBounds, focus }
    );
  }, [step, complete, targetBounds, focus, camera.status, dispatchFit]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const observer = new ResizeObserver(() => dispatchFit('auto-fit', 'always', 'instant'));
    observer.observe(container);
    return () => observer.disconnect();
  }, [dispatchFit]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = container.getBoundingClientRect();
      dispatchCamera({
        type: 'zoom-around',
        factor: Math.exp(-event.deltaY * 0.0015),
        cx: event.clientX - rect.left,
        cy: event.clientY - rect.top,
        transition: 'instant',
      });
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dispatchCamera({ type: 'drag-start', x: event.clientX, y: event.clientY });
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    dispatchCamera({ type: 'drag-move', x: event.clientX, y: event.clientY });
  };

  const endDrag = () => {
    dispatchCamera({ type: 'drag-end' });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const pan = 40;
    const moves: Record<string, () => void> = {
      '+': () => zoomFromCentre(1.2),
      '=': () => zoomFromCentre(1.2),
      '-': () => zoomFromCentre(1 / 1.2),
      '0': () => dispatchFit('manual-fit'),
      w: () => dispatchCamera({ type: 'pan-by', dx: 0, dy: pan }),
      s: () => dispatchCamera({ type: 'pan-by', dx: 0, dy: -pan }),
      a: () => dispatchCamera({ type: 'pan-by', dx: pan, dy: 0 }),
      d: () => dispatchCamera({ type: 'pan-by', dx: -pan, dy: 0 }),
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      move();
    }
  };

  const stageView: StageView = {
    zoomIn: () => zoomFromCentre(1.2),
    zoomOut: () => zoomFromCentre(1 / 1.2),
    fit: () => dispatchFit('manual-fit'),
    scale: camera.status === 'unfitted' ? 1 : camera.scale,
  };

  const smooth =
    (camera.status === 'auto' || camera.status === 'manual') && camera.transition === 'smooth';

  return (
    <div className={[styles.frame, className].filter(Boolean).join(' ')} style={style}>
      {/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
      <div
        id={target.container}
        ref={containerRef}
        className={styles.surface}
        data-dragging={camera.status === 'dragging' || undefined}
        role="application"
        aria-roledescription="drawing"
        aria-label={`${label}. Drag to pan, scroll to zoom, or focus and use plus, minus and 0 to fit.`}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      >
        {/* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
        <svg
          id={idOf(target.canvas)}
          ref={svgRef}
          className={styles.canvas}
          data-smooth={smooth || undefined}
          style={
            camera.status === 'unfitted'
              ? { opacity: 0 }
              : { transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})` }
          }
        />
      </div>
      <div id={target.codeContainer} className={styles.hiddenCode} aria-hidden="true">
        <svg id={idOf(target.code)} />
      </div>
      {children?.(stageView)}
    </div>
  );
};

export default Stage;
