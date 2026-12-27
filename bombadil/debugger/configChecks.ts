// Compares the Configure tab shown with the model (configWatch.ts): the tab,
// which sections show content, the type rows and their roles, selects and
// errors, and each stack row's role and error. Which variables are listed is
// the stepping spec's (B9). Pure, so it is unit tested in Node.
import { splitRow, stackRoleOf, type ConfigWatch, type TypeSetting } from './configWatch.ts';

export type ShownRow = { text: string; role: string; selects: readonly string[]; error: string | null };

/** A section is null when its content is not on the page. */
export type ShownConfig = { tab: string | null; types: readonly ShownRow[] | null; stack: readonly ShownRow[] | null };

export const ROLE_NAMES = { linkedList: 'Linked List Node', notVisualized: 'Not Visualized' } as const;
export const TYPE_ERROR = 'Error: No possible linked list annotation can be made.';
export const STACK_ERROR = 'Error: Local Variable is not a pointer linked list annotation can be made.';

type Row = { role: string; selects: readonly string[]; error: string | null };

const show = (value: unknown): string => JSON.stringify(value);

function typeRowOf(setting: TypeSetting): Row {
  switch (setting.status) {
    case 'notVisualized':
      return { role: ROLE_NAMES.notVisualized, selects: [], error: null };
    case 'linkedList':
      return { role: ROLE_NAMES.linkedList, selects: [setting.data, setting.next], error: null };
    case 'impossible':
      return { role: ROLE_NAMES.linkedList, selects: [], error: TYPE_ERROR };
    default:
      return setting satisfies never;
  }
}

function stackRowOf(watch: ConfigWatch, text: string): Row {
  const role = stackRoleOf(watch, text);
  const pointer = splitRow(text).type.endsWith('*');
  return { role: ROLE_NAMES[role], selects: [], error: role === 'linkedList' && !pointer ? STACK_ERROR : null };
}

/** How the row differs from the one expected (its role, error and selects, the latter for type rows only), or null. */
function rowDifference(where: string, expected: Row, shown: ShownRow, withSelects: boolean): string | null {
  const pick = ({ role, error, selects }: Row) => (withSelects ? { role, error, selects } : { role, error });
  const want = show(pick(expected));
  const got = show(pick(shown));
  return want === got ? null : `${where}: expected ${want}, shown ${got}`;
}

function typesDifference(watch: ConfigWatch, rows: readonly ShownRow[]): string | null {
  const types = watch.status === 'listed' ? watch.types : [];
  const names = types.map((t) => t.name);
  const shownNames = rows.map((r) => r.text);
  if (show(shownNames) !== show(names)) return `Types: expected rows ${show(names)}, shown ${show(shownNames)}`;
  if (watch.status !== 'listed') return null;
  for (const [i, type] of types.entries()) {
    const setting = Object.hasOwn(watch.settings, type.name) ? watch.settings[type.name] : null;
    const problem = setting && rowDifference(`Types ${show(type.name)}`, typeRowOf(setting), rows[i], true);
    if (problem) return problem;
  }
  return null;
}

function stackDifference(watch: ConfigWatch, rows: readonly ShownRow[]): string | null {
  if (watch.status === 'empty' && rows.length > 0) return `Stack Variable: expected no rows before the first step, shown ${show(rows.map((r) => r.text))}`;
  for (const row of rows) {
    const problem = rowDifference(`Stack Variable ${show(row.text)}`, stackRowOf(watch, row.text), row, false);
    if (problem) return problem;
  }
  return null;
}

/** Whether a section's content should be on the page, and the difference if it is not as expected. */
function sectionDifference(
  name: string,
  expectedOpen: boolean,
  rows: readonly ShownRow[] | null,
  compare: (rows: readonly ShownRow[]) => string | null,
): string | null {
  if (!expectedOpen) return rows === null ? null : `${name}: expected closed, its content is shown`;
  return rows === null ? `${name}: expected open, no content shown` : compare(rows);
}

/**
 * The first role button or tab that differs from the model, or null. No fade
 * is involved, so it must hold at once. Type rows the model does not list
 * (left over from a session just compiled away) are skipped, and so are the
 * rows of an empty model.
 */
export function rolesDifference(watch: ConfigWatch, shown: ShownConfig): string | null {
  if (shown.tab !== watch.view.tab) return `expected tab ${show(watch.view.tab)}, shown ${show(shown.tab)}`;
  if (watch.status !== 'listed') return null;
  for (const row of shown.types ?? []) {
    const setting = Object.hasOwn(watch.settings, row.text) ? watch.settings[row.text] : null;
    const role = setting && typeRowOf(setting).role;
    if (role && row.role !== role) return `Types ${show(row.text)}: expected role ${show(role)}, shown ${show(row.role)}`;
  }
  for (const row of shown.stack ?? []) {
    const role = ROLE_NAMES[stackRoleOf(watch, row.text)];
    if (row.role !== role) return `Stack Variable ${show(row.text)}: expected role ${show(role)}, shown ${show(row.role)}`;
  }
  return null;
}

/** The open select: its type row, field and the options it offers. */
export type OpenSelect = { row: string; field: 'data' | 'next'; options: readonly string[] };

/** How the options of the open select differ from the type's fields, in order, or null. Null too when no select is open. */
export function optionsDifference(watch: ConfigWatch, select: OpenSelect | null): string | null {
  if (select === null) return null;
  const type = watch.status === 'listed' ? watch.types.find((t) => t.name === select.row) : undefined;
  const offered = type ? (select.field === 'data' ? type.values : type.nexts) : [];
  if (show(select.options) === show(offered)) return null;
  return `${show(select.row)} ${select.field}: expected options ${show(offered)}, shown ${show(select.options)}`;
}

/** The first difference between the panel and the model, or null. */
export function configDifference(watch: ConfigWatch, shown: ShownConfig): string | null {
  const { view } = watch;
  if (shown.tab !== view.tab) return `expected tab ${show(view.tab)}, shown ${show(shown.tab)}`;
  const inConfigure = view.tab === 'configure';
  return (
    sectionDifference('Types', inConfigure && view.typesOpen, shown.types, (rows) => typesDifference(watch, rows)) ??
    sectionDifference('Stack Variable', inConfigure && view.stackOpen, shown.stack, (rows) => stackDifference(watch, rows))
  );
}
