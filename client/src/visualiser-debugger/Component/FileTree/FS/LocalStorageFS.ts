import { IFileDirNode, IFileFileNode, IFileSystem, INITIAL_LOCAL_STORAGE_FS } from './IFileSystem';
import { isReservedEntryName } from './entryNames';
import { useSaveStatusStore } from '../../../Store/saveStatusStore';
import { useTreeVersionStore } from '../../../Store/treeVersionStore';

const isValidEntryName = (name: string): boolean =>
  name.length > 0 && !name.includes('/') && !isReservedEntryName(name);

/**
 * Makes every item in the tree reachable by its path. Older versions stored wrong `path` and `parentPath` fields,
 * saved stray `data` onto folders when no file was open, and allowed names no path can reach: `src/a.c` means a.c
 * in src, and an item with no name means its folder.
 */
const repairPaths = (dir: IFileDirNode): void => {
  if (Object.hasOwn(dir, 'data')) {
    delete (dir as unknown as Record<string, unknown>).data;
  }
  Object.entries(dir.children).forEach(([oldName, child]) => {
    let name = oldName.replaceAll('/', '_') || 'unnamed';
    if (name === '__proto__') name = `_${name}`;
    if (name !== oldName) {
      while (Object.hasOwn(dir.children, name) || name === '__proto__') name = `_${name}`;
      delete dir.children[oldName];
      dir.children[name] = child;
    }
    child.name = name;
    child.parentPath = dir.path;
    child.path = `${dir.path}/${name}`;
    if (child.type === 'dir') repairPaths(child);
  });
};

export class LocalStorageFS implements IFileSystem {
  root: IFileDirNode;

  initialize(): IFileDirNode {
    const data = localStorage.getItem('fileSystem');
    if (data) {
      this.root = JSON.parse(data);
      repairPaths(this.root);
    } else {
      this.root = INITIAL_LOCAL_STORAGE_FS;
      repairPaths(this.root);
      this.saveChanges(); // Save the initial structure to localStorage
    }

    return this.root;
  }

  constructor() {
    this.root = this.initialize();
  }

  addFile(file: IFileFileNode): boolean {
    if (!isValidEntryName(file.name)) return false;
    const dir = this.getDirFromPath(file.parentPath);
    if (!dir) return false;

    if (Object.hasOwn(dir.children, file.name)) {
      return false;
    }
    dir.children[file.name] = file;
    this.itemsChanged();
    return true;
  }

  addDir(dir: IFileDirNode): boolean {
    if (!dir.parentPath || !isValidEntryName(dir.name)) return false;
    const parentDir = this.getDirFromPath(dir.parentPath);
    if (!parentDir) return false;

    if (Object.hasOwn(parentDir.children, dir.name)) {
      return false;
    }
    parentDir.children[dir.name] = dir;
    this.itemsChanged();
    return true;
  }

  deleteFile(file: IFileFileNode | IFileDirNode): void {
    if (!file.parentPath) return;
    const parent = this.getDirFromPath(file.parentPath);
    if (parent && Object.hasOwn(parent.children, file.name)) {
      delete parent.children[file.name];
      this.itemsChanged();
    }
  }

  getFileFromPath(path: string): IFileFileNode | undefined {
    const node = this.findNodeByPath(path);
    return node?.type === 'file' ? node : undefined;
  }

  getDirFromPath(path: string): IFileDirNode | undefined {
    const node = this.findNodeByPath(path);
    return node?.type === 'dir' ? node : undefined;
  }

  getRootDirectory(): IFileDirNode {
    return this.root;
  }

  private itemsChanged(): void {
    this.saveChanges();
    useTreeVersionStore.setState(({ version }) => ({ version: version + 1 }));
  }

  /** Saves the tree to `localStorage`. When storage is full the tree stays in memory for the session. */
  saveChanges(): void {
    try {
      localStorage.setItem('fileSystem', JSON.stringify(this.root));
      useSaveStatusStore.setState({ status: 'saved' });
    } catch (error) {
      useSaveStatusStore.setState({ status: 'failed' });
      console.warn('Could not save the file tree to localStorage:', error);
    }
  }

  /**
   * The item at exactly this path. A missing part never falls back to the nearest folder: callers delete and edit
   * what they get.
   */
  // TODO: Not cached, refactor later to increase performance
  private findNodeByPath(path: string): IFileDirNode | IFileFileNode | undefined {
    const segments = path.split('/').filter(Boolean);
    if (segments[0] === this.root.name) segments.shift();

    return segments.reduce<IFileDirNode | IFileFileNode | undefined>(
      (node, segment) =>
        node?.type === 'dir' && Object.hasOwn(node.children, segment)
          ? node.children[segment]
          : undefined,
      this.root
    );
  }

  doesDirExists(dirPath: string): boolean {
    return Boolean(dirPath) && this.getDirFromPath(dirPath) !== undefined;
  }
}
