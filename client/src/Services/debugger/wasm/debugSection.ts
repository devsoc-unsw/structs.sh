/** A type, named the way C writes a type on its own: `int`, `struct node *`, `int [3]`. */
export type DebugType =
  | { kind: 'int'; name: string; size: number; signed: boolean }
  | { kind: 'float'; name: string; size: number }
  | { kind: 'pointer'; name: string; size: number; to: number | null }
  | {
      kind: 'struct';
      name: string;
      size: number;
      /** A bit-field also has its first bit from the struct's start, and its width. */
      fields: {
        name: string;
        type: number;
        offset: number;
        bitOffset?: number;
        bitSize?: number;
      }[];
    }
  | { kind: 'array'; name: string; size: number; of: number; count: number }
  | { kind: 'typedef' | 'qualified'; name: string; size: number; to: number | null }
  | { kind: 'other'; name: string; size: number };

/**
 * An array whose length each call works out as it runs, and keeps at `offset`
 * from its frame base. clang calls that `variable`, as the array's name does:
 * `int [__vla_expr0]`.
 */
export type VariableLengthArray = {
  kind: 'variable-length array';
  name: string;
  of: number;
  length: { variable: string; offset: number };
};

/**
 * A variable, and where it lives: at an offset from the call's frame base, at
 * the address in wasm local `local` as the statement starts, as a struct passed
 * by value or a variable-length array does, or always at `address`, as a
 * function's `static` variable does.
 */
export type DebugVariable = { name: string; type: number } & (
  | { offset: number }
  | { local: number }
  | { address: number }
);

export type DebugSection = {
  /** The C names of the functions `structs.enter` reports. */
  functions: string[];
  /** Each statement `structs.line` reports: its line and the variables in scope. */
  statements: {
    line: number;
    /** Innermost scope first, and `static` variables last. */
    variables: DebugVariable[];
  }[];
  types: (DebugType | VariableLengthArray)[];
};

export type TypeDeclaration = {
  typeName: string;
  fields: { name: string; typeName: string }[];
};

const EMPTY: DebugSection = { functions: [], statements: [], types: [] };

export const readDebugSection = (module: WebAssembly.Module): DebugSection => {
  const [section] = WebAssembly.Module.customSections(module, 'structs.debug');
  return section ? JSON.parse(new TextDecoder().decode(section)) : EMPTY;
};

/** The index of the type `index` is, seen through typedefs and qualifiers. */
export const resolveTypeIndex = (types: DebugType[], index: number): number => {
  const type = types[index];
  if ((type.kind === 'typedef' || type.kind === 'qualified') && type.to !== null) {
    return resolveTypeIndex(types, type.to);
  }
  return index;
};

/** The type `index` is, seen through typedefs and qualifiers. */
export const resolveType = (types: DebugType[], index: number): DebugType =>
  types[resolveTypeIndex(types, index)];

export const isAnonymousStruct = (struct: { name: string }) => struct.name.includes('{');

export const unqualifiedType = (types: DebugType[], index: number): DebugType => {
  const type = types[index];
  return type.kind === 'qualified' && type.to !== null ? unqualifiedType(types, type.to) : type;
};

const structOf = (types: DebugSection['types'], index: number | null) => {
  const type = index === null ? null : types[index];
  if (type?.kind === 'typedef' || type?.kind === 'qualified') return structOf(types, type.to);
  return type?.kind === 'struct' ? type : null;
};

/**
 * The named struct types, and typedefs of them, that the program's variables
 * use directly or through pointers, arrays and fields.
 */
export const structDeclarations = (debug: DebugSection): TypeDeclaration[] => {
  const { types } = debug;
  const seen = new Set<number>();
  const declarations: TypeDeclaration[] = [];
  const visit = (index: number | null) => {
    if (index === null || seen.has(index)) return;
    seen.add(index);
    const type = types[index];
    const struct = structOf(types, index);
    const named = type.kind === 'typedef' || (type.kind === 'struct' && !isAnonymousStruct(type));
    if (struct?.kind === 'struct' && named) {
      declarations.push({
        typeName: type.name,
        fields: struct.fields.map((field) => ({
          name: field.name,
          typeName: types[field.type].name,
        })),
      });
    }
    if (type.kind === 'pointer' || type.kind === 'typedef' || type.kind === 'qualified') {
      visit(type.to);
    } else if (type.kind === 'array' || type.kind === 'variable-length array') {
      visit(type.of);
    } else if (type.kind === 'struct') {
      type.fields.forEach((field) => visit(field.type));
    }
  };
  debug.statements.forEach((statement) =>
    statement.variables.forEach((variable) => visit(variable.type))
  );
  return declarations;
};
