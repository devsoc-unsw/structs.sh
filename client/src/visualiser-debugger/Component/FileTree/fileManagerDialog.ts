import type { SelectedTreeItem } from '@/visualiser-debugger/Store/userFsStateStore';
import type { IFileDirNode, IFileFileNode, IFileSystem, IFileType } from './FS/IFileSystem';

export type DeleteDialogTarget =
  | { kind: 'root' }
  | { kind: 'missing' }
  | { kind: 'node'; node: IFileFileNode | IFileDirNode };

export type DialogState =
  | { status: 'closed' }
  | { status: 'create'; itemType: IFileType; name: string }
  | { status: 'delete'; target: DeleteDialogTarget };

export type DialogEvent =
  | { type: 'openCreate'; itemType: IFileType }
  | { type: 'changeName'; name: string }
  | { type: 'openDelete'; target: DeleteDialogTarget }
  | { type: 'close' };

export const CLOSED_DIALOG: DialogState = { status: 'closed' };

export function transitionDialog(state: DialogState, event: DialogEvent): DialogState {
  switch (event.type) {
    case 'openCreate':
      return { status: 'create', itemType: event.itemType, name: '' };
    case 'changeName':
      return state.status === 'create' ? { ...state, name: event.name } : state;
    case 'openDelete':
      return { status: 'delete', target: event.target };
    case 'close':
      return state.status === 'closed' ? state : CLOSED_DIALOG;
    default:
      return event satisfies never;
  }
}

export function resolveDeleteTarget(
  fileSystem: IFileSystem,
  selectedItem: SelectedTreeItem
): DeleteDialogTarget {
  switch (selectedItem.kind) {
    case 'file': {
      const file = fileSystem.getFileFromPath(selectedItem.path);
      return file ? { kind: 'node', node: file } : { kind: 'missing' };
    }
    case 'dir': {
      if (selectedItem.path === 'root') return { kind: 'root' };
      const dir = fileSystem.getDirFromPath(selectedItem.path);
      return dir ? { kind: 'node', node: dir } : { kind: 'missing' };
    }
    default:
      return selectedItem satisfies never;
  }
}

export function deleteDialogCopy(target: DeleteDialogTarget): {
  title: string;
  description: string;
} {
  switch (target.kind) {
    case 'root':
      return {
        title: 'Nothing selected to delete',
        description: 'Select a file or folder inside root to delete it.',
      };
    case 'missing':
      return {
        title: 'Nothing selected to delete',
        description: 'The selected item no longer exists.',
      };
    case 'node':
      return target.node.type === 'dir'
        ? {
            title: `Are you sure you want to delete folder "${target.node.name}"?`,
            description: `Deleting "${target.node.name}" permanently removes this folder and all files inside it.`,
          }
        : {
            title: `Are you sure you want to delete file "${target.node.name}"?`,
            description: `Deleting "${target.node.name}" is permanent and cannot be undone.`,
          };
    default:
      return target satisfies never;
  }
}
