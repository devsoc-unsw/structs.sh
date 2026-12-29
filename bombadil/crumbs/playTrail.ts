// How far playback came since the place seen before (3a.5), as pure functions
// for playExtractor.ts, also across the toolbar's actions. Play, Pause, a new
// speed and Previous step never move the place on, and Next step with one
// stage only plays: so it can only have moved on by playing, at the run's pace
// (speedRates.ts). Not so Next step while an action lands: during a Next step
// it first jumps to that one's end (B53). Run and Replay play from 0. A move
// of ours to another place loses the trail until the toolbar shows it, and so
// does a run that is gone. While playing or landing, a place counts from when
// it was first seen: a page that stalls shows an old place for a while. Unit
// tested in Node.
import { NAMES, type PlaybackAction, type PlaybackWatch, type Stages } from './playbackWatch.ts';
import type { Sample } from './speedRates.ts';

export type Trail =
  | { status: 'lost' }
  /** The place seen last in `run`, from when it was first seen while playing or landing; `speed` is the fastest since. */
  | { status: 'on'; run: string; sample: Sample };
/**
 * How the place may have moved since the state before: `on` by playing only;
 * `started` by Run or Replay, from 0; `starting` when one of them was used and
 * the toolbar does not show it yet; `jumped` by any other action of ours.
 */
export type Moved = 'on' | 'started' | 'starting' | 'jumped';
/** `sample`: the place shown, or null when there is none to follow; `watch`: the toolbar's watch now. */
export type TrailInput = { run: string; sample: Sample | null; watch: PlaybackWatch['status']; moved: Moved };
/** From one place to a later one, at no more than `speed`. */
export type Passed = { from: Sample; to: Sample; speed: number };

export const LOST: Trail = { status: 'lost' };

/** `action`: the one of this state on the toolbar, taken from `was`; `ran` and `cleared`: Run, or a swap or Skip, was clicked; `watch`: the toolbar's watch now. */
export type MovedBy = { action: PlaybackAction | null; was: PlaybackWatch['status']; ran: boolean; cleared: boolean; watch: PlaybackWatch; stages: Stages | null };

export function movedOf({ action, was, ran, cleared, watch, stages }: MovedBy): Moved {
  if (ran || (action?.type === 'toggle' && was === 'complete')) return 'started';
  const onlyPlays = action === null || action.type === 'toggle' || action.type === 'back' || (action.type === 'next' && stages === 'one' && was !== 'landing');
  if (cleared || !onlyPlays) return 'jumped';
  if (watch.status === 'playing' && watch.place === null) return 'starting';
  if (watch.status !== 'landing') return 'on';
  const { action: by } = watch.landing;
  if (by === 'Replay') return 'starting';
  return by === NAMES.play || by === 'Pause' || by === NAMES.back || (by === NAMES.next && stages === 'one' && watch.landing.quick !== true) ? 'on' : 'jumped';
}

export function trailTransition(trail: Trail, input: TrailInput): { trail: Trail; passed: Passed | null } {
  const { run, sample, watch, moved } = input;
  if (moved === 'starting') return { trail, passed: null };
  if (sample === null) return { trail: LOST, passed: null };
  if (moved === 'started') return { trail: { status: 'on', run, sample: { ...sample, slider: 0 } }, passed: null };
  // Still landing, the toolbar may show the place it was moved from.
  if (moved === 'jumped' && watch === 'landing') return { trail: LOST, passed: null };
  const on: Trail = { status: 'on', run, sample };
  if (moved === 'jumped' || trail.status === 'lost' || trail.run !== run) return { trail: on, passed: null };
  const from = trail.sample;
  const speed = Math.max(from.speed, sample.speed);
  if ((watch === 'playing' || watch === 'landing') && from.slider === sample.slider) return { trail: { status: 'on', run, sample: { ...from, speed } }, passed: null };
  return { trail: on, passed: sample.slider > from.slider ? { from, to: sample, speed } : null };
}
