export type Point = { x: number; y: number };

/** Where an arrow runs, corner by corner, from one node to the next. */
export type EdgeRoute = {
  /** `back` goes over the list to a node no further right, as a circular list's last arrow does. */
  kind: 'straight' | 'back';
  points: Point[];
};

/** From a node's centre to where an arrow leaves it, and to where one stops short of it. */
const LEAVE = 64;
const STOP = 80;
/** An arrow going back turns up this far right of its node, and passes this far above the other. */
const TURN_RIGHT = 100;
const PASS_ABOVE = 130;

/** The arrow between nodes centred at `from` and `to`. */
export function edgeRoute(from: Point, to: Point): EdgeRoute {
  if (to.x <= from.x) {
    const right = from.x + TURN_RIGHT;
    const top = to.y - PASS_ABOVE;
    return {
      kind: 'back',
      points: [
        { x: from.x + LEAVE, y: from.y },
        { x: right, y: from.y },
        { x: right, y: top },
        { x: to.x, y: top },
        { x: to.x, y: to.y - STOP },
      ],
    };
  }
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  return {
    kind: 'straight',
    points: [
      { x: from.x + Math.cos(angle) * LEAVE, y: from.y + Math.sin(angle) * LEAVE },
      { x: to.x - Math.cos(angle) * STOP, y: to.y - Math.sin(angle) * STOP },
    ],
  };
}

/** `points` as an SVG path drawn from the first one, each corner rounded by `radius`. */
export function roundedPath(points: Point[], radius: number): string {
  const [start] = points;
  const at = ({ x, y }: Point) => `${x - start.x} ${y - start.y}`;
  /** The point `radius` away from `corner`, towards `end`. */
  const towards = (corner: Point, end: Point): Point => {
    const length = Math.hypot(end.x - corner.x, end.y - corner.y);
    return {
      x: corner.x + ((end.x - corner.x) * radius) / length,
      y: corner.y + ((end.y - corner.y) * radius) / length,
    };
  };
  const corners = points
    .slice(1, -1)
    .map(
      (corner, i) =>
        `L ${at(towards(corner, points[i]))} Q ${at(corner)} ${at(towards(corner, points[i + 2]))}`
    );
  return ['M 0 0', ...corners, `L ${at(points[points.length - 1])}`].join(' ');
}
