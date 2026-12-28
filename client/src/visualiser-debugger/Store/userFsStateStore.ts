import { create } from 'zustand';
import { IFileSystem } from '../Component/FileTree/FS/IFileSystem';
import { LocalStorageFS } from '../Component/FileTree/FS/LocalStorageFS';

export type SelectedTreeItem = { kind: 'dir'; path: string } | { kind: 'file'; path: string };

type UserFileSystemState = {
  fileSystem: IFileSystem;
  currFocusDirPath: string;
  currFocusFilePath: string;
  selectedItem: SelectedTreeItem;
  /** The file last compiled, which the timeline belongs to. Selecting another file leaves it. */
  debuggedFile: { name: string; path: string } | null;
};

type Action = {
  setFocusDirPath: (path: string) => void;
  setFocusFilePath: (path: string) => void;
  selectFile: (filePath: string, parentDirPath: string) => void;
  clearDeletedDir: (deletedDirPath: string) => void;
  resetRootPaths: () => void;
  setDebuggedFile: (name: string, path: string) => void;
};

const ROOT_SELECTION: SelectedTreeItem = { kind: 'dir', path: 'root' };

export const useUserFsStateStore = create<UserFileSystemState & Action>((set) => ({
  fileSystem: new LocalStorageFS(),
  currFocusDirPath: 'root',
  currFocusFilePath: '',
  selectedItem: ROOT_SELECTION,
  debuggedFile: null,
  setFocusDirPath: (path: string) => {
    set({ currFocusDirPath: path, selectedItem: { kind: 'dir', path } });
  },
  setFocusFilePath: (path: string) => {
    set((state) => ({
      currFocusFilePath: path,
      selectedItem: path ? { kind: 'file', path } : { kind: 'dir', path: state.currFocusDirPath },
    }));
  },
  selectFile: (filePath: string, parentDirPath: string) => {
    set({
      currFocusFilePath: filePath,
      currFocusDirPath: parentDirPath,
      selectedItem: { kind: 'file', path: filePath },
    });
  },
  clearDeletedDir: (deletedDirPath: string) => {
    set((state) => {
      const openWasDeleted =
        state.currFocusFilePath === deletedDirPath ||
        state.currFocusFilePath.startsWith(`${deletedDirPath}/`);
      return {
        currFocusFilePath: openWasDeleted ? '' : state.currFocusFilePath,
        currFocusDirPath: 'root',
        selectedItem: ROOT_SELECTION,
      };
    });
  },
  resetRootPaths: () => {
    set({ currFocusFilePath: '', currFocusDirPath: 'root', selectedItem: ROOT_SELECTION });
  },
  setDebuggedFile: (name: string, path: string) => {
    set({ debuggedFile: { name, path } });
  },
}));
