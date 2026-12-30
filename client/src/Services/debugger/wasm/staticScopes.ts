import { cppLanguage } from '@codemirror/lang-cpp';
import { partitionPoint } from './partitionPoint';

/**
 * Clang associates block statics with the function in DWARF. Recover the
 * declaration and closing brace from the editor parser. Use the same one-based
 * lines and UTF-8 byte columns as clang. Leave unrecognised declarations alone.
 */
export const staticScopes = (source: string) => {
  const encoder = new TextEncoder();
  if (!source.includes('static')) return new Uint8Array();
  const starts = [
    0,
    ...Array.from(source.matchAll(/\r\n?|\n/g), (match) => match.index + match[0].length),
  ];
  const position = (at: number) => {
    const line = partitionPoint(starts, (start) => start <= at);
    return [line, encoder.encode(source.slice(starts[line - 1], at)).length + 1];
  };
  const rows: string[] = [];
  cppLanguage.parser.parse(source).iterate({
    enter(ref) {
      if (ref.name !== 'Declaration') return;
      const declaration = ref.node;
      const block = declaration.parent;
      if (block?.name !== 'CompoundStatement' || block.parent?.name === 'FunctionDefinition')
        return;
      const close = block.getChild('}');
      if (!close || !declaration.getChild('static')) return;
      const end = position(close.from);
      for (let child = declaration.firstChild; child; child = child.nextSibling) {
        // The first identifier of each declarator, ignoring its initialiser.
        let name = child;
        while (name.name !== 'Identifier' && name.firstChild) name = name.firstChild;
        if (name.name === 'Identifier') {
          rows.push([source.slice(name.from, name.to), ...position(name.from), ...end].join(' '));
        }
      }
    },
  });
  return encoder.encode(rows.join('\n'));
};
