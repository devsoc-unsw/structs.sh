import type { DebuggerPage } from './debugger-page';

/** A string is a file holding that text; an object is a folder. */
export type FileTree = { [name: string]: string | FileTree };

type StoredItem = { name: string; path: string; parentPath?: string } & (
  | { type: 'file'; data: string }
  | { type: 'dir'; children: Record<string, StoredItem> }
);

const stored = (item: string | FileTree, name: string, parentPath?: string): StoredItem => {
  const path = parentPath === undefined ? name : `${parentPath}/${name}`;
  if (typeof item === 'string') return { name, path, parentPath, type: 'file', data: item };
  const children = Object.entries(item).map(([child, value]) => [child, stored(value, child, path)]);
  return { name, path, parentPath, type: 'dir', children: Object.fromEntries(children) };
};

/** Opens the debugger with `files` in its root folder and expands `folders`, from the top down. Nothing is open. */
export async function openFiles({ page }: DebuggerPage, files: FileTree, folders: string[]): Promise<void> {
  await page.addInitScript((root) => {
    localStorage.setItem('Onboarding', 'done'); // skip the guided tour
    localStorage.setItem('fileSystem', JSON.stringify(root));
  }, stored(files, 'root'));
  await page.goto('/debugger');
  for (const folder of folders) await page.getByRole('button', { name: folder, exact: true, expanded: false }).click();
}

/** The file pane's rows from top to bottom, such as `root[open] a.c work[closed]`. */
export async function paneRows({ page }: DebuggerPage): Promise<string> {
  const rows = await page.locator('.rootDirectory button').evaluateAll((buttons) =>
    buttons.map((button) => {
      const expanded = button.getAttribute('aria-expanded');
      if (expanded === null) return button.textContent;
      return `${button.getAttribute('aria-label')}[${expanded === 'true' ? 'open' : 'closed'}]`;
    }),
  );
  return rows.join(' ');
}
