import type { NumberType } from './randomPrograms';

// Writes C that prints a program's variables, and its structs on the heap, as recordRun gives them,
// for recordedVariables.test.ts. Decimals are printed as "#1.5", as JSON has no NaN, and whole
// numbers as "=15", as JavaScript rounds those past 2 ** 53, which recordRun gives as text.

/** A printf format, and the C given to it. */
type Printed = { format: string; given: string[] };

/** A variable or field: its type's name, and how to print its value. */
export type Local = { typeName: string; value: Printed };

const name = (text: string): Printed => ({ format: `"${text}"`, given: [] });

const address = (c: string): Printed => ({ format: '"0x%x"', given: [`(unsigned)(${c})`] });

const list = (items: Printed[]): Printed => ({
  format: `[${items.map(({ format }) => format).join(',')}]`,
  given: items.flatMap(({ given }) => given),
});

const fields = (values: Record<string, Printed>): Printed => ({
  format: `{${Object.entries(values)
    .map(([field, { format }]) => `"${field}":${format}`)
    .join(',')}}`,
  given: Object.values(values).flatMap(({ given }) => given),
});

const mapped = <T, U>(from: Record<string, T>, to: (value: T, key: string) => U) =>
  Object.fromEntries(Object.entries(from).map(([key, value]) => [key, to(value, key)]));

export const numberLocal = (type: NumberType, c: string): Local => {
  const typeName = type === 'unsigned' ? 'unsigned int' : type;
  if (type === 'float' || type === 'double')
    return { typeName, value: { format: '"#%.17g"', given: [c] } };
  const whole =
    type === 'unsigned long long'
      ? { format: '"=%llu"', given: [c] }
      : { format: '"=%lld"', given: [`(long long)${c}`] };
  return { typeName, value: whole };
};

export const arrayLocal = (type: NumberType, size: number, c: string): Local => ({
  typeName: `${type} [${size}]`,
  value: list(Array.from({ length: size }, (_, i) => numberLocal(type, `${c}[${i}]`).value)),
});

export const textLocal = (size: number, c: string): Local => ({
  typeName: `char [${size}]`,
  value: { format: '"\\"%s\\""', given: [c] },
});

export const pointerLocal = (to: string, c: string): Local => ({
  typeName: `${to} *`,
  value: address(c),
});

const structLocal = (typeName: string, of: Record<string, Local>): Local => ({
  typeName,
  value: fields(mapped(of, ({ value }) => value)),
});

const innerFields = (c: string) => ({
  s: numberLocal('short', `${c}.s`),
  f: numberLocal('float', `${c}.f`),
});

const pairFields = (c: string) => ({
  c: numberLocal('signed char', `${c}.c`),
  d: numberLocal('double', `${c}.d`),
  l: numberLocal('long long', `${c}.l`),
  in: structLocal('struct inner', innerFields(`${c}.in`)),
  a: arrayLocal('int', 3, `${c}.a`),
  next: pointerLocal('struct pair', `${c}.next`),
});

export const pairLocal = (c: string): Local => structLocal('struct pair', pairFields(c));

const described = ({ typeName, value }: Local) => fields({ typeName: name(typeName), value });

const heapEntry = (typeName: string, c: string, of: Record<string, Local>) =>
  fields({
    addr: address(`&${c}`),
    typeName: name(typeName),
    value: fields(mapped(of, described)),
  });

// JSON escapes a string as C does.
const printf = ({ format, given }: Printed) =>
  `printf(${[JSON.stringify(format), ...given].join(', ')});`;

const heapPair = list([
  heapEntry('struct pair', '(*live[printing])', pairFields('(*live[printing])')),
  heapEntry('struct inner', '(*live[printing]).in', innerFields('(*live[printing]).in')),
]);

/** Goes after programPrelude.ts, for `printVariables`. */
export const PRINT_HEAP = `int printing;
void print_heap(void) {
  for (printing = 0; printing < lives; printing++) { ${printf({ ...heapPair, format: `${heapPair.format},` })} }
}`;

/** One line of C, which prints `@<look> ` then these variables and the heap as a line of JSON. */
export const printVariables = (look: number, locals: Record<string, Local>) => {
  const variables = fields(
    mapped(locals, ({ typeName, value }, variable) =>
      fields({ addr: address(`&${variable}`), typeName: name(typeName), value })
    )
  );
  const start = printf({ format: `\n@${look} {"heap":[`, given: [] });
  const end = printf({ ...variables, format: `[]],"variables":${variables.format}}\n` });
  return `${start} print_heap(); ${end}`;
};

type Variables = Record<string, { addr: string; typeName: string; value: unknown }>;
type Heap = Record<string, { addr: string; typeName: string; value: Variables }>;

const readNumbers = (_key: string, value: unknown) => {
  if (typeof value !== 'string') return value;
  const digits = value.slice(1);
  if (value.startsWith('#'))
    return Number(digits.replace('inf', 'Infinity').replace('-nan', 'nan'));
  if (value.startsWith('=')) return Number.isSafeInteger(Number(digits)) ? Number(digits) : digits;
  return value;
};

/** What `printVariables` printed, each time it ran. */
export const readPrinted = (output: string): { look: number; variables: Variables; heap: Heap }[] =>
  [...output.matchAll(/^@(\d+) (.*)$/gm)].map(([, look, json]) => {
    const { heap, variables } = JSON.parse(json, readNumbers);
    return {
      look: Number(look),
      variables,
      heap: Object.fromEntries(heap.flat().map((entry: { addr: string }) => [entry.addr, entry])),
    };
  });
