// Paths and immutable updates for the file manager's tree (filesWatch.ts). Pure.
import type { FolderNode, Path, TreeNode } from './filesWatch.ts';

/** The path's parent, or null for 'root'. */
export function parentOf(path: Path): Path | null {
  const slash = path.lastIndexOf('/');
  return slash === -1 ? null : path.slice(0, slash);
}

export const childPath = (folder: Path, name: string): Path => `${folder}/${name}`;
export const isAtOrBelow = (path: Path, top: Path): boolean => path === top || path.startsWith(`${top}/`);

/** The node at the path, or null when any segment is missing (never an ancestor, unlike the page's B14). */
export function nodeAt(tree: FolderNode, path: Path): TreeNode | null {
  const [first, ...rest] = path.split('/');
  if (first !== tree.name) return null;
  let node: TreeNode = tree;
  for (const name of rest) {
    if (node.kind !== 'folder') return null;
    const child: TreeNode | undefined = node.children.find((c) => c.name === name);
    if (!child) return null;
    node = child;
  }
  return node;
}

/** The tree with the folder at `path` replaced by `change(folder)`; the same tree when it is missing. */
export function withFolder(tree: FolderNode, path: Path, change: (folder: FolderNode) => FolderNode): FolderNode {
  const [first, ...rest] = path.split('/');
  if (first !== tree.name) return tree;
  const visit = (folder: FolderNode, names: string[]): FolderNode => {
    if (names.length === 0) return change(folder);
    const [name, ...below] = names;
    const child = folder.children.find((c) => c.name === name);
    if (child?.kind !== 'folder') return folder;
    const updated = visit(child, below);
    if (updated === child) return folder;
    return { ...folder, children: folder.children.map((c) => (c === child ? updated : c)) };
  };
  return visit(tree, rest);
}

/** The tree without the node at `path`. */
export function withoutNode(tree: FolderNode, path: Path): FolderNode {
  const parent = parentOf(path);
  const name = path.slice(path.lastIndexOf('/') + 1);
  if (parent === null) return tree;
  return withFolder(tree, parent, (folder) => ({ ...folder, children: folder.children.filter((c) => c.name !== name) }));
}
