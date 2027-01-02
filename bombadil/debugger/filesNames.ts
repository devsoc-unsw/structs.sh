// Names the file manager spec (2c.1) types into the create dialog and shell.

/**
 * Typed one or two at a time: plain names, names the seeded tree uses in
 * other folders, spaces inside and around, unicode, dots, upper case, markup,
 * blanks (Create must stay disabled) and pieces that extend another name.
 */
export const NAME_PIECES: readonly string[] = [
  'notes.c',
  'main.c',
  'util',
  'Data',
  'hello.c',
  'counter.c',
  'work',
  'lists',
  'empty',
  'root',
  'constructor',
  'toString',
  'hasOwnProperty',
  '__proto__',
  'a/b',
  'my file.c',
  ' pad.c',
  'pad.c ',
  ' ',
  '   ',
  'héllo.c',
  '日本.c',
  '🙂.c',
  '.',
  '.hidden',
  'a.b.c',
  '..',
  'README',
  'Main.C',
  '<b>x',
  '2',
  '.c',
  ' copy',
];

/** Longest name typed. */
export const MAX_NAME_LENGTH = 24;

/** Only skip numeric inputs. JS orders integer keys first, while the model appends entries. */
export const isDigitsOnly = (name: string): boolean => /^\d+$/.test(name);

/** The pane and shell must refuse these names when creating entries. */
export const isForbiddenName = (name: string): boolean => name === '.' || name === '..' || name === '__proto__';

/** Regexp source matching exactly this text, for TypeText. */
export const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
