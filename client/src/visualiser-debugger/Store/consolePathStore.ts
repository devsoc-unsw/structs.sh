// Store console curr working directory
import { create } from 'zustand';
import { useUserFsStateStore } from './userFsStateStore';
import { useGlobalStore } from './globalStateStore';
import { IFileFileNode, IFileDirNode } from '../Component/FileTree/FS/IFileSystem';
import { isReservedEntryName } from '../Component/FileTree/FS/entryNames';

interface ConsolePathState {
  prefix: string;
  currWorkingDir: string;
  setPrefix: (updatedPrefix: string) => void;
  setCurrWorkingDir: (newWorkingDir: string) => void;
  updatePrefixPath: (newPath: string) => void;
  clearConsole: () => void;
  printWorkingDir: () => void;
  createNewDir: (newDirName: string) => void;
  changeDir: (dirPath: string) => void;
  listFiles: (path?: string) => void;
  createNewFile: (newFileName: string) => void;
  removeFile: (fileName: string) => void;
}

/** `path` without its empty parts: `work//sub/` is `work/sub`, and `/` is ''. */
const withoutEmptyParts = (path: string) => path.split('/').filter(Boolean).join('/');

/** The folder or file that `cd` and `ls` mean by `path`. Whether it exists is for the caller to check. */
const resolvePath = (workingDir: string, path: string): string => {
  const target = withoutEmptyParts(path);
  if (target === '' || target === 'root') return 'root';
  // Cannot go further than the root directory
  if (target === '..') return workingDir.split('/').slice(0, -1).join('/') || 'root';
  return `${workingDir}/${target}`;
};

const useConsolePathStore = create<ConsolePathState>((set, get) => ({
  prefix: `structs.sh/root % `, // prefix path is set to root
  currWorkingDir: 'root',
  setPrefix: (updatedPrefix: string) => set({ prefix: updatedPrefix }),
  setCurrWorkingDir: (newWorkingDir) => set({ currWorkingDir: newWorkingDir }),
  updatePrefixPath: (newPath) => {
    const { setCurrWorkingDir, setPrefix } = get();
    setCurrWorkingDir(newPath);
    setPrefix(`structs.sh/${newPath} % `);
  },
  clearConsole: () => {
    const { resetConsoleChunks } = useGlobalStore.getState();
    resetConsoleChunks();
  },
  printWorkingDir: () => {
    const { currWorkingDir } = get();
    const { appendConsoleChunks } = useGlobalStore.getState();
    appendConsoleChunks(`/${currWorkingDir}\n`);
  },
  createNewDir: (newDirName: string) => {
    const { currWorkingDir } = get();
    const { fileSystem } = useUserFsStateStore.getState();
    const { appendConsoleChunks } = useGlobalStore.getState();

    // Error checking
    if (newDirName.length === 0) {
      appendConsoleChunks('mkdir: missing operand\n');
      return;
    }

    if (newDirName.includes('/')) {
      appendConsoleChunks(`mkdir: cannot create directory ${newDirName}\n`);
      return;
    }

    if (isReservedEntryName(newDirName)) {
      appendConsoleChunks(`mkdir: cannot create directory ${newDirName}\n`);
      return;
    }

    if (!fileSystem.doesDirExists(currWorkingDir)) {
      appendConsoleChunks(`mkdir: ${newDirName}: No such file or directory\n`);
      return;
    }

    const newFolder: IFileDirNode = {
      name: newDirName,
      path: `${currWorkingDir}/${newDirName}`,
      type: 'dir',
      children: {},
      parentPath: currWorkingDir,
    };

    if (!fileSystem.addDir(newFolder)) {
      appendConsoleChunks('failed to create a new directory, directory exists\n');
      return;
    }

    fileSystem.saveChanges();
  },
  changeDir: (dirPath) => {
    const { currWorkingDir, updatePrefixPath } = get();
    const { fileSystem } = useUserFsStateStore.getState();
    const { appendConsoleChunks } = useGlobalStore.getState();

    const newPath = resolvePath(currWorkingDir, dirPath);
    // Going up always works, so that a deleted working folder can be left.
    if (currWorkingDir.startsWith(`${newPath}/`)) {
      updatePrefixPath(newPath);
      return;
    }

    if (fileSystem.getFileFromPath(newPath)) {
      appendConsoleChunks(`cd: ${dirPath}: Not a directory\n`);
      return;
    }

    const doesDirExists = fileSystem.doesDirExists(newPath);
    if (!doesDirExists) {
      appendConsoleChunks(`cd: ${dirPath}: No such file or directory\n`);
      return;
    }

    updatePrefixPath(newPath);
  },
  listFiles: (path = '') => {
    const { currWorkingDir } = get();
    const { fileSystem } = useUserFsStateStore.getState();
    const { appendConsoleChunks } = useGlobalStore.getState();

    const target = path === '' ? currWorkingDir : resolvePath(currWorkingDir, path);
    if (path !== '' && fileSystem.getFileFromPath(target)) {
      appendConsoleChunks(`${path}\n`);
      return;
    }

    const filesInCurrDir = fileSystem.getDirFromPath(target)?.children;
    if (filesInCurrDir === undefined) {
      appendConsoleChunks(`ls: ${path || '.'}: No such file or directory\n`);
      return;
    }
    let filelist = '';
    Object.values(filesInCurrDir).forEach((currFile) => {
      const fileName = currFile.name.trim();
      if (fileName.length > 0) {
        filelist = `${filelist} ${fileName.trim()}`;
      }
    });
    filelist = filelist.trim();
    appendConsoleChunks(`${filelist}\n`);
  },
  createNewFile: (newFileName: string) => {
    const { currWorkingDir } = get();
    const { fileSystem } = useUserFsStateStore.getState();
    const { appendConsoleChunks } = useGlobalStore.getState();

    // Error handling
    if (newFileName.length === 0) {
      appendConsoleChunks('touch: missing operand\n');
      return;
    }

    if (newFileName.includes('/')) {
      appendConsoleChunks(`Unable to create file: '/' cannot exists in a file name.\n`);
      return;
    }
    // Handle creating multiple files at the same time
    const files = newFileName.split(/\s+/).filter(Boolean);
    if (!fileSystem.doesDirExists(currWorkingDir)) {
      files.forEach((file) => appendConsoleChunks(`touch: ${file}: No such file or directory\n`));
      return;
    }
    files.forEach((file) => {
      if (isReservedEntryName(file)) {
        appendConsoleChunks(`Unable to create file: '${file}' is not allowed.\n`);
        return;
      }
      const newFile: IFileFileNode = {
        name: file,
        path: `${currWorkingDir}/${file}`,
        type: 'file',
        data: '',
        parentPath: currWorkingDir,
      };
      fileSystem.addFile(newFile);
    });
  },
  removeFile: (fileName: string) => {
    const { currWorkingDir } = get();
    const { fileSystem, currFocusFilePath, resetRootPaths } = useUserFsStateStore.getState();
    const { appendConsoleChunks } = useGlobalStore.getState();

    if (fileName.length === 0) {
      appendConsoleChunks('rm: missing operand\n');
      return;
    }

    const target = withoutEmptyParts(fileName);
    const filePath = target === '' ? 'root' : `${currWorkingDir}/${target}`;
    // Check if file exists
    const fileToBeDeleted = fileSystem.getFileFromPath(filePath);
    if (!fileToBeDeleted) {
      if (fileSystem.getDirFromPath(filePath)) {
        appendConsoleChunks(`rm: ${fileName}: is not a file\n`);
      } else {
        appendConsoleChunks(`rm: ${fileName}: No such file exists\n`);
      }
      return;
    }

    const isOpen = fileSystem.getFileFromPath(currFocusFilePath) === fileToBeDeleted;
    fileSystem.deleteFile(fileToBeDeleted);
    if (isOpen) resetRootPaths();
  },
}));

export default useConsolePathStore;
