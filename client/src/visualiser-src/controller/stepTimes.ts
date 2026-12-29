/** The latest step time more than 25ms before `now`, or 0 when there is none. */
export const previousStepTime = (timestamps: readonly number[], now: number): number => {
  const earlier = timestamps.filter((t) => t + 25 < now);
  return earlier.length > 0 ? Math.max(...earlier) : 0;
};

/** Step times in order, dropping any within 2ms of the one before. */
export const distinctStepTimes = (timestamps: readonly number[]): number[] =>
  [...timestamps].sort((a, b) => a - b).filter((t, i, sorted) => i === 0 || t - sorted[i - 1] > 2);

/** The first step time more than 1ms after `now`, or null when there is none. */
export const nextStepTime = (stepTimes: readonly number[], now: number): number | null =>
  stepTimes.find((t) => t > now + 1) ?? null;

/** From `start` until the next one, with the code line it highlights, or null to leave the last one lit. */
export type TimelineSegment = { start: number; line: number | null };

/** The code line highlighted at `now`, or null before the first. */
export const lineAt = (segments: readonly TimelineSegment[], now: number): number | null =>
  segments.filter(({ start, line }) => start <= now && line !== null).at(-1)?.line ?? null;
