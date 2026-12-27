// The days finished in this browser, as the ending spec (3a.4) knows them: a
// pure record of the dated crumbs it saw finished, by reply name, and the
// streak the page must show for a crumb. The client keeps its own record
// (localStorage "crumbs.history"); this one is the spec's, never read from
// the client's and never imported from client/, so a change there is caught.
// Days in a row go by the calendar, by date, not by the order they were
// finished in. Unit tested in Node.
import type { Finished } from './runWatch.ts';
import { arrayCrumbOf } from './swapWatch.ts';

/** Finished dated crumbs, by reply name. */
export type Days = Readonly<Record<string, Finished>>;

const DAY_MS = 24 * 60 * 60 * 1000;

/** A reply's date as a day number (days since 1970), or null when its crumb has no date. */
function dayOf(reply: string): number | null {
  const { date } = arrayCrumbOf(reply);
  if (date === undefined) return null;
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (found === null) return null;
  return Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) / DAY_MS;
}

/** The days with this reply's game finished. An undated reply is never kept: the same object. */
export function finishDay(days: Days, reply: string, game: Finished): Days {
  if (dayOf(reply) === null) return days;
  return { ...days, [reply]: game };
}

/** The streak the page must show for this reply's crumb, 0 for none; null when it has no date. */
export function streakOf(days: Days, reply: string): number | null {
  const today = dayOf(reply);
  if (today === null) return null;
  const done = new Set(Object.keys(days).flatMap((name) => dayOf(name) ?? []));
  let day = done.has(today) ? today : today - 1;
  let streak = 0;
  while (done.has(day)) {
    streak += 1;
    day -= 1;
  }
  return streak;
}

/** The days a text (JSON.stringify of Days) holds; none for null. */
export function daysFrom(text: string | null): Days {
  if (text === null) return {};
  const parsed: unknown = JSON.parse(text);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`The spec's days are not a record: ${text}`);
  return parsed as Days;
}
