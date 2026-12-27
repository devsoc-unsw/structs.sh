// Whether a following drawing at rest on /crumbs is fitted (3a.7c), pure, for
// cameraExtractor.ts. The client (stageBounds.ts, fitView) centres the box
// round the drawing's visible shapes in its stage, at scale 1.25 when it fits
// so, else as large as leaves 5% of the stage's width (at most 56px) free at
// the left and right and 8% of its height (at most 56px) at the top and
// bottom. Two loads may differ by about 1px (late fonts), so each edge and the
// centre may be off by 2px, and by `loose` of the stage's size more (once a
// run is over the end may be off by up to 1%, B56). While a
// run plays no fit is asked, only that what shows is inside the stage
// (outsideDifference). Unit tested in Node.

export type Rect = { x: number; y: number; width: number; height: number };

/** How far each edge or the centre may be off, in px, with nothing loose. */
const SLACK_PX = 2;
const PADDING_PX = 56;
const BIGGEST = 1.25;
const SCALE_SLACK = 0.001;

const px = (n: number): string => `${Math.round(n * 10) / 10}px`;

/** How a following drawing at rest is not fitted, in words; null when it is. box: round the visible shapes, stage: both in window px; loose: the share of the stage's size it may be off (0 before a run, 0.01 after one). */
export function fitDifference(box: Rect | null, stage: Rect, scale: number, loose: number): string | null {
  if (box === null || box.width <= 0 || box.height <= 0) return 'The drawing shows no shapes to fit';
  const slack = { x: SLACK_PX + loose * stage.width, y: SLACK_PX + loose * stage.height };
  const free = { x: Math.min(PADDING_PX, stage.width * 0.05), y: Math.min(PADDING_PX, stage.height * 0.08) };
  const off = {
    x: box.x + box.width / 2 - (stage.x + stage.width / 2),
    y: box.y + box.height / 2 - (stage.y + stage.height / 2),
  };
  if (Math.abs(off.x) > slack.x || Math.abs(off.y) > slack.y) return `The drawing is not centred in its stage: its centre is off by ${px(off.x)}, ${px(off.y)}`;
  // How far into the free margin each side reaches (above 0: into it).
  const into = {
    left: stage.x + free.x - box.x,
    right: box.x + box.width - (stage.x + stage.width - free.x),
    top: stage.y + free.y - box.y,
    bottom: box.y + box.height - (stage.y + stage.height - free.y),
  };
  const over = (Object.entries(into) as [keyof typeof into, number][]).find(([side, by]) => by > (side === 'left' || side === 'right' ? slack.x : slack.y));
  if (over !== undefined) return `The drawing reaches ${px(over[1])} into the free margin at the ${over[0]}`;
  if (scale > BIGGEST + SCALE_SLACK) return `The drawing is drawn at scale ${scale}, over ${BIGGEST}`;
  if (Math.abs(scale - BIGGEST) <= SCALE_SLACK) return null;
  const across = Math.abs(into.left) <= slack.x && Math.abs(into.right) <= slack.x;
  const down = Math.abs(into.top) <= slack.y && Math.abs(into.bottom) <= slack.y;
  return across || down ? null : `The drawing is drawn at scale ${scale}, below ${BIGGEST}, yet reaches neither both free margins left and right nor top and bottom`;
}

/** How a following drawing reaches out of its stage while a run plays, in words; null when it does not, or shows nothing yet. */
export function outsideDifference(box: Rect | null, stage: Rect): string | null {
  if (box === null) return null;
  const out = Math.max(stage.x - box.x, box.x + box.width - (stage.x + stage.width), stage.y - box.y, box.y + box.height - (stage.y + stage.height));
  return out <= SLACK_PX ? null : `The drawing reaches ${px(out)} out of its stage, though the player did not move it`;
}
