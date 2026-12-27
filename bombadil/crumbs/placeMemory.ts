// The same place of a run looks the same (3a.5), as a pure function for
// playExtractor.ts. It keeps the first view (step caption, drawings and
// readouts) of each place of one run, by slider value in tenths, and says how
// a new view differs: the same place looks different, or, between any two
// places kept, the step or a count but Margin goes down as the slider goes
// up. The extractor gives it only paused and complete places, once the page
// has settled there. A new run forgets the old one; at most 60 views are kept,
// spread as widely as can be. Unit tested in Node.
import { stepOf } from './runChecks.ts';
import type { Drawing, Readout } from './swapChecks.ts';

/** What the stages show at a place: caption, drawings and readouts. */
export type View = { caption: string; drawings: Drawing[]; readouts: Readout[] };
/** The views of one run on the stages, by slider value in tenths. */
export type Memory = { run: string; views: Readonly<Record<string, View>> };

export const NO_MEMORY: Memory = { run: '', views: {} };
const MOST_VIEWS = 60;
/** The one count that may go either way as the run goes on. */
const MARGIN = 'Margin';

const keyOf = (slider: number): string => String(Math.round(slider * 10));
const sameView = (a: View, b: View): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The numbers that never go down as the run goes on: the step, and every whole-number readout but Margin, by name. */
function countsOf(view: View): Map<string, number> {
  const counts = new Map<string, number>();
  const step = stepOf(view.caption);
  if (step !== null) counts.set('the step', step.step);
  for (const { label, value } of view.readouts) {
    if (label !== MARGIN && /^-?\d+$/.test(value)) counts.set(label, Number(value));
  }
  return counts;
}

/** Why `later` (at a higher slider) cannot come after `earlier`, or null. */
function wentDown(earlier: View, later: View, at: [string, string]): string | null {
  const before = countsOf(earlier);
  for (const [name, value] of countsOf(later)) {
    const was = before.get(name);
    if (was !== undefined && value < was) return `${name} is ${value} at slider ${at[1]}, though it was ${was} at the earlier ${at[0]}`;
  }
  return null;
}

/** The key of the view kept nearest to `key` (but itself), which goes when the memory is full. */
function nearest(views: Readonly<Record<string, View>>, key: string): string | null {
  let best: string | null = null;
  for (const other of Object.keys(views)) {
    if (other !== key && (best === null || Math.abs(Number(other) - Number(key)) < Math.abs(Number(best) - Number(key)))) best = other;
  }
  return best;
}

/** Remembers the view of a place of `run` at `slider`, and says how it differs from what was kept. */
export function remember(memory: Memory, run: string, slider: number, view: View): { memory: Memory; difference: string | null } {
  const key = keyOf(slider);
  if (memory.run !== run) return { memory: { run, views: { [key]: view } }, difference: null };
  const kept = memory.views[key];
  if (kept !== undefined) {
    return { memory, difference: sameView(kept, view) ? null : `the place at slider ${slider} looks different the second time: ${JSON.stringify(view)}, not ${JSON.stringify(kept)}` };
  }
  let difference: string | null = null;
  for (const [other, seen] of Object.entries(memory.views)) {
    const at: [string, string] = [String(Number(other) / 10), String(slider)];
    difference = Number(other) < Number(key) ? wentDown(seen, view, at) : wentDown(view, seen, [String(slider), at[0]]);
    if (difference !== null) break;
  }
  const views: Record<string, View> = { ...memory.views, [key]: view };
  if (Object.keys(views).length > MOST_VIEWS) {
    const gone = nearest(views, key);
    if (gone !== null) delete views[gone];
  }
  return { memory: { run, views }, difference };
}
