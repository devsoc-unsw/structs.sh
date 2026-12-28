// What the Configure tab should show (2c.3), as a pure reducer over what the
// person did: the tab and sections shown, each type's role and fields, and
// the stack roles chosen by variable name. Settings survive section toggles
// and tabs, as they should (B30, for the types' settings, is gated in configActions.ts). Unit tested
// in Node.
import { canBeList, type FieldName, type TypeInfo } from './annotatePrograms.ts';

export type TypeSetting =
  | { status: 'notVisualized' }
  | { status: 'linkedList'; data: FieldName; next: FieldName }
  // Linked List Node on a type that cannot be one: the error shows.
  | { status: 'impossible' };

export type Role = 'linkedList' | 'notVisualized';

export type View = { tab: 'configure' | 'inspect'; typesOpen: boolean; stackOpen: boolean };

export type ConfigWatch =
  // No session, or no step yet.
  | { status: 'empty'; view: View }
  | {
      status: 'listed';
      view: View;
      types: readonly TypeInfo[];
      settings: Readonly<Record<string, TypeSetting>>;
      /** Only what the person chose, by variable name. */
      stack: Readonly<Record<string, Role>>;
      /** The latest step's index. */
      latest: number;
      /** The latest step's index when a setting last changed (0 at first). */
      changedAt: number;
    };

type Listed = Extract<ConfigWatch, { status: 'listed' }>;

export type ConfigEvent =
  | { type: 'compiled' }
  // The first one lists the types with their defaults; a later one only moves latest.
  | { type: 'stepArrived'; latest: number; types: readonly TypeInfo[] }
  | { type: 'typeRoleChosen'; name: string; role: Role }
  | { type: 'fieldChosen'; name: string; field: 'data' | 'next'; choice: FieldName }
  // `row` as shown, such as `struct item * list`.
  | { type: 'stackRoleChosen'; row: string; role: Role }
  | { type: 'sectionToggled'; section: 'types' | 'stack' }
  | { type: 'tabSelected'; tab: View['tab'] };

/** No session, Configure selected, both sections open. */
export const FRESH_CONFIG: ConfigWatch = {
  status: 'empty',
  view: { tab: 'configure', typesOpen: true, stackOpen: true },
};

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

/** A list at its first choices, or Not Visualized for a type that cannot be one. */
export const defaultSetting = (type: TypeInfo): TypeSetting =>
  canBeList(type) ? { status: 'linkedList', data: type.values[0], next: type.nexts[0] } : { status: 'notVisualized' };

const sameSetting = (a: TypeSetting, b: TypeSetting): boolean =>
  a.status === b.status &&
  (a.status !== 'linkedList' || (b.status === 'linkedList' && a.data === b.data && a.next === b.next));

const settingOf = (watch: Listed, name: string): TypeSetting | null =>
  Object.hasOwn(watch.settings, name) ? watch.settings[name] : null;

/** Whether a listed type's Node Data or Next Node is not the first choice; false unless it is a list. */
export function isFieldChanged(watch: ConfigWatch, name: string, field: 'data' | 'next'): boolean {
  if (watch.status !== 'listed') return false;
  const type = watch.types.find((t) => t.name === name);
  const setting = settingOf(watch, name);
  if (!type || setting?.status !== 'linkedList') return false;
  return field === 'data' ? setting.data !== type.values[0] : setting.next !== type.nexts[0];
}

/** True when no session is listed, or every type has its default settings. */
export const areTypesDefault = (watch: ConfigWatch): boolean => {
  switch (watch.status) {
    case 'empty':
      return true;
    case 'listed':
      return watch.types.every((type) => {
        const setting = settingOf(watch, type.name);
        return setting === null || sameSetting(setting, defaultSetting(type));
      });
    default:
      return assertNever(watch);
  }
};

/** A stack row's variable name (its last word) and its type. */
export const splitRow = (row: string): { name: string; type: string } => {
  const trimmed = row.trim();
  const at = trimmed.lastIndexOf(' ');
  return { name: trimmed.slice(at + 1), type: trimmed.slice(0, Math.max(at, 0)).trim() };
};

/** The role a stack row shows: the person's choice for that name, else linkedList for a pointer. */
export const stackRoleOf = (watch: ConfigWatch, row: string): Role => {
  const { name, type } = splitRow(row);
  if (watch.status === 'listed' && Object.hasOwn(watch.stack, name)) return watch.stack[name];
  return type.endsWith('*') ? 'linkedList' : 'notVisualized';
};

/** The watch with this setting; the same object when it is already so. */
const withSetting = (watch: Listed, name: string, setting: TypeSetting): ConfigWatch => {
  const before = settingOf(watch, name);
  if (before !== null && sameSetting(before, setting)) return watch;
  return { ...watch, settings: { ...watch.settings, [name]: setting }, changedAt: watch.latest };
};

function onStepArrived(state: ConfigWatch, event: Extract<ConfigEvent, { type: 'stepArrived' }>): ConfigWatch {
  switch (state.status) {
    case 'empty': {
      const settings: Record<string, TypeSetting> = {};
      for (const type of event.types) settings[type.name] = defaultSetting(type);
      return { status: 'listed', view: state.view, types: event.types, settings, stack: {}, latest: event.latest, changedAt: 0 };
    }
    case 'listed':
      return state.latest === event.latest ? state : { ...state, latest: event.latest };
    default:
      return assertNever(state);
  }
}

function onTypeRole(state: Listed, event: Extract<ConfigEvent, { type: 'typeRoleChosen' }>): ConfigWatch {
  const type = state.types.find((t) => t.name === event.name);
  const setting = settingOf(state, event.name);
  if (!type || !setting) return state;
  switch (event.role) {
    case 'notVisualized':
      return withSetting(state, type.name, { status: 'notVisualized' });
    case 'linkedList':
      if (setting.status !== 'notVisualized') return state;
      return withSetting(state, type.name, canBeList(type) ? defaultSetting(type) : { status: 'impossible' });
    default:
      return assertNever(event.role);
  }
}

function onFieldChosen(state: Listed, event: Extract<ConfigEvent, { type: 'fieldChosen' }>): ConfigWatch {
  const type = state.types.find((t) => t.name === event.name);
  const setting = settingOf(state, event.name);
  if (!type || setting?.status !== 'linkedList') return state;
  switch (event.field) {
    case 'data':
      return type.values.includes(event.choice) ? withSetting(state, type.name, { ...setting, data: event.choice }) : state;
    case 'next':
      return type.nexts.includes(event.choice) ? withSetting(state, type.name, { ...setting, next: event.choice }) : state;
    default:
      return assertNever(event.field);
  }
}

function onStackRole(state: Listed, event: Extract<ConfigEvent, { type: 'stackRoleChosen' }>): ConfigWatch {
  if (stackRoleOf(state, event.row) === event.role) return state;
  const { name } = splitRow(event.row);
  return { ...state, stack: { ...state.stack, [name]: event.role }, changedAt: state.latest };
}

function onSectionToggled(state: ConfigWatch, section: 'types' | 'stack'): ConfigWatch {
  switch (section) {
    case 'types':
      return { ...state, view: { ...state.view, typesOpen: !state.view.typesOpen } };
    case 'stack':
      return { ...state, view: { ...state.view, stackOpen: !state.view.stackOpen } };
    default:
      return assertNever(section);
  }
}

/** Only a listed session has rows to change. */
const onListed = (state: ConfigWatch, change: (listed: Listed) => ConfigWatch): ConfigWatch =>
  state.status === 'listed' ? change(state) : state;

export function transition(state: ConfigWatch, event: ConfigEvent): ConfigWatch {
  switch (event.type) {
    case 'compiled':
      return state.status === 'empty' ? state : { status: 'empty', view: state.view };
    case 'stepArrived':
      return onStepArrived(state, event);
    case 'typeRoleChosen':
      return onListed(state, (listed) => onTypeRole(listed, event));
    case 'fieldChosen':
      return onListed(state, (listed) => onFieldChosen(listed, event));
    case 'stackRoleChosen':
      return onListed(state, (listed) => onStackRole(listed, event));
    case 'sectionToggled':
      return onSectionToggled(state, event.section);
    case 'tabSelected':
      return state.view.tab === event.tab ? state : { ...state, view: { ...state.view, tab: event.tab } };
    default:
      return assertNever(event);
  }
}
