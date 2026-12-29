import { PointerEvent, ReactNode, useEffect, useRef } from 'react';
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from '@ui-sdk/react/slider';
import { usePlayback, usePlaybackSnapshot } from './playback';
import { draggedTo, followPointer, grabAt, shownProgress } from './scrubber';

export interface StepScrubberClasses {
  root?: string;
  control?: string;
  track?: string;
  indicator?: string;
  thumb?: string;
}

interface StepScrubberProps {
  classes: StepScrubberClasses;
  label?: string;
  thumb?: ReactNode;
}

const StepScrubber = ({ classes, label = 'Animation progress', thumb }: StepScrubberProps) => {
  const session = usePlayback();
  const progress = usePlaybackSnapshot((s) => s.progress);
  const duration = usePlaybackSnapshot((s) => s.duration);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  /** Stops the drag under way, if any. */
  const stopDragRef = useRef<() => void>(() => {});
  const hasRun = duration !== 0;
  useEffect(() => (hasRun ? () => stopDragRef.current() : undefined), [hasRun]);

  // The slider's own drag stops the pointer at the rail's ends, so a thumb held off its middle never
  // reached them. This one stops the thumb there instead.
  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    // Like the slider, a drag follows the first finger only.
    if (track === null || !hasRun || event.button !== 0 || !event.isPrimary) return;
    const onThumb = thumbRef.current?.contains(event.target as Node) === true;
    const shown = onThumb ? shownProgress(session.getSnapshot().progress) : null;
    const grab = grabAt(event.clientX, track.getBoundingClientRect(), shown);
    if (grab === null) return;
    stopDragRef.current();
    stopDragRef.current = followPointer(track.ownerDocument, event.pointerId, (clientX) => {
      const to = draggedTo(grab, clientX);
      if (to !== shownProgress(session.getSnapshot().progress)) session.seekToPercent(to);
    });
  };

  return (
    <Slider
      className={classes.root}
      value={shownProgress(progress)}
      min={0}
      max={100}
      step={0.1}
      largeStep={10}
      disabled={!hasRun}
      format={(value: number) => `${Math.round(value)}%`}
      onValueChange={(value, details) => {
        if (details.reason === 'imperative') return;
        if (details.reason === 'drag') {
          details.cancel();
          return;
        }
        session.seekToPercent(Array.isArray(value) ? value[0] : value);
      }}
    >
      <SliderControl className={classes.control} onPointerDown={startDrag}>
        <SliderTrack ref={trackRef} className={classes.track}>
          <SliderIndicator className={classes.indicator} />
          <SliderThumb ref={thumbRef} className={classes.thumb} aria-label={label}>
            {thumb}
          </SliderThumb>
        </SliderTrack>
      </SliderControl>
    </Slider>
  );
};

export default StepScrubber;
