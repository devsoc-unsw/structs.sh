// Pure predicates over the operations panel, the data actions and the
// workspace as a whole, plus the share-link segments the actions visit.
// Nothing here imports Bombadil, so Node can load it directly in
// shellChecks.test.mjs; shellProperties.ts wraps them in temporal properties.
import type { CopyLinkStatus, VisualiserInputKind, VisualiserRoute } from './parsers.ts';

/** One operation input: its label, what it takes, and its value and state. */
export type OperationInputState = {
  label: string;
  kind: VisualiserInputKind;
  value: string;
  invalid: boolean;
  focused: boolean;
};

/** What the operations panel shows: absent while loading, or its operation and inputs. */
export type OperationsStateInput =
  | { kind: 'absent' }
  | {
      kind: 'present';
      selectedOp: string | null;
      operationCount: number;
      inputs: OperationInputState[];
      errorText: string;
    };

/** What the New, Clear and Copy link buttons show: absent while loading, or their state. */
export type DataActionsStateInput =
  | { kind: 'absent' }
  | {
      kind: 'present';
      buttonCount: number;
      hasNewButton: boolean;
      hasClearButton: boolean;
      copyStatus: CopyLinkStatus;
      anyDisabled: boolean;
    };

/** Which parts of the workspace have loaded, and whether the stage camera is finite and fitted. */
export type WorkspaceHealthInput = {
  operations: { kind: 'absent' } | { kind: 'present'; operationCount: number; selectedOp: string | null };
  playback: { kind: 'absent' | 'present' };
  dataActions: { kind: 'absent' | 'present' };
  hasSvg: boolean;
  hasVisibleShapes: boolean;
  cameraTransform: string;
  hasInvalidCameraTransform: boolean;
};

/** Engine messages, or NaN and undefined, that should never reach the user unreworded. */
const LEAKED_ERROR =
  /Argument\(s\)|Invalid arguments|positive integer|must be between|Invalid data structure|\bNaN\b|\bundefined\b/i;

/**
 * The operations panel is consistent: before `session.attach` populates its
 * radios (`operationCount === 0`), no selection, inputs or error appear; once
 * loaded, an operation is chosen, errors match invalid inputs, and no raw
 * engine message leaks.
 */
export function isOperationsConsistent(ops: OperationsStateInput): boolean {
  if (ops.kind === 'absent') return true;
  if (ops.operationCount < 0) return false;
  if (LEAKED_ERROR.test(ops.errorText)) return false;
  const hasError = ops.errorText.trim().length > 0;
  if (ops.operationCount === 0) {
    return ops.selectedOp === null && ops.inputs.length === 0 && !hasError;
  }
  if (ops.selectedOp === null || ops.selectedOp.trim().length === 0) return false;
  if (ops.inputs.length === 0) return !hasError;
  return hasError === ops.inputs.some((input) => input.invalid);
}

/** New, Clear and Copy link are all there, enabled, and Copy link has a known label. */
export function isDataActionsConsistent(dataActions: DataActionsStateInput): boolean {
  if (dataActions.kind === 'absent') return true;
  return (
    dataActions.buttonCount === 3 &&
    dataActions.hasNewButton &&
    dataActions.hasClearButton &&
    dataActions.copyStatus !== 'unknown' &&
    !dataActions.anyDisabled
  );
}

/** Copy link is back to its idle label, or the data actions are gone. */
export function hasCopyFeedbackSettled(dataActions: DataActionsStateInput): boolean {
  return dataActions.kind === 'absent' || dataActions.copyStatus === 'idle';
}

/**
 * On a visualiser route, operations have populated (`session.attach` ran),
 * transport and data actions are mounted, the SVG exists with a finite camera,
 * and whenever visible shapes are drawn the stage camera has fitted (`cameraTransform !== ''`).
 */
export function isVisualiserWorkspaceReady(
  route: VisualiserRoute,
  health: WorkspaceHealthInput,
): boolean {
  if (route.kind !== 'visualiser') return true;
  return (
    health.operations.kind === 'present' &&
    health.operations.operationCount >= 1 &&
    health.operations.selectedOp !== null &&
    health.operations.selectedOp.trim().length > 0 &&
    health.playback.kind === 'present' &&
    health.dataActions.kind === 'present' &&
    health.hasSvg &&
    !health.hasInvalidCameraTransform &&
    (!health.hasVisibleShapes || health.cameraTransform !== '')
  );
}

/**
 * Share-link data segments to visit: the clean route, valid and boundary
 * lists, hash-table slots (s + 11 two-character buckets, xx a tombstone and
 * -- empty), and malformed segments the client must shrug off.
 */
export const SHARE_LINK_SEGMENTS: readonly (string | null)[] = [
  null,
  'empty',
  '0099',
  '050505',
  '10203040',
  's0011xx22--------------',
  's0001020304050607080910',
  'sxxxxxxxxxxxxxxxxxxxxxx',
  'not-numbers',
  'NaN',
  'Infinity',
  '1',
  '123',
  '1a2b',
  '-1-2-3',
  's123',
  's0101------------------',
  's----00----------------',
  'sZZ--------------------',
  '0102030405060708091011121314',
];

/** The visualiser path for `topic`, with `segment` as its share-link data if given. */
export function buildSharePath(topic: string, segment: string | null): string {
  return segment === null ? `/visualiser/${topic}` : `/visualiser/${topic}/${segment}`;
}

/**
 * `path` carrying the current page's `?engine=` choice, so share-link visits
 * stay on the engine the run started with. An engine already in `path` wins.
 * Note: `StructureNav`'s `<Link>` elements in `visualiser-nav.ts` currently
 * drop query strings on topic switches until the client preserves them.
 */
export function withPreservedEngineQuery(path: string, currentSearch: string): string {
  const engine = new URLSearchParams(currentSearch).get('engine')?.trim() ?? '';
  if (!engine) return path;
  const url = new URL(path, 'http://local.invalid');
  if (!url.searchParams.has('engine')) url.searchParams.set('engine', engine);
  return `${url.pathname}${url.search}${url.hash}`;
}
