import {
  as,
  declareNumber,
  declareStruct,
  numberCalled,
  type Scope,
  type Value,
  write,
} from './expressionSource';
import type { Look } from './programLooks';
import { PRELUDE } from './programPrelude';
import type { NumberType, ProgramFunction, RandomProgram } from './randomPrograms';
import { createWriter } from './statementSource';
import { PRINT_HEAP } from './variablePrinting';

// Writes the programs of randomPrograms.ts as C. They always compile, and end: loops share `fuel`,
// and only `climb` calls itself. They set every local before it's read, and never go through NULL,
// as those are the two things the instrumenter means to change. They may change a variable twice in
// one expression: C leaves the order open, but both runs are of the same compiled program.

const GLOBALS: Pick<Scope, 'numbers' | 'arrays' | 'structs'> = {
  numbers: [
    numberCalled('counter', 'int'),
    numberCalled('ratio', 'double'),
    numberCalled('table[1]', 'long long'),
  ],
  arrays: [{ name: 'table', size: 4 }],
  structs: [],
};

const cType = (type: NumberType | 'struct' | 'void') => (type === 'struct' ? 'struct pair' : type);

const returning = (type: ProgramFunction['returns']) => (value: Value) => {
  if (type === 'void') return `{ note(${value.c}); return; }`;
  return type === 'struct' ? `return make_pair(${value.c});` : `return ${as(type, value)};`;
};

const writeFunction = (
  signature: ProgramFunction,
  index: number,
  callable: Scope['callable'],
  looks: Look[] | null
): string => {
  const name = `f${index}`;
  const parameters = signature.parameters.map((type, i) => ({ type, name: `p${i}` }));
  const leave = { returning: returning(signature.returns), label: 'out' };
  const withParameters = parameters.reduce<Scope>(
    (known, { type, name: parameter }) =>
      type === 'struct' ? declareStruct(known, parameter) : declareNumber(known, parameter, type),
    { ...GLOBALS, locals: {}, blocks: [[]], callable, inLoop: false, leave }
  );
  const scope = declareNumber(withParameters, 'kept', 'long long');
  const types = parameters.map(({ type }) => cType(type)).join(', ') || 'void';
  const declared =
    parameters.map(({ type, name: parameter }) => `${cType(type)} ${parameter}`).join(', ') ||
    'void';
  // A line is one step, however much is on it, so only its first look would be a step.
  const looksInside = signature.onOneLine ? null : looks;
  const writer = createWriter(name, looksInside);
  const result = write(signature.result, scope);
  const body = [
    'static long long kept = 7;',
    '{',
    ...writer.block(signature.body, scope),
    '}',
    'out:;',
    // By default, clang builds a struct that's returned by name in the caller's memory.
    ...(signature.returns === 'struct'
      ? [
          `struct pair made = make_pair(${result.c});`,
          ...writer.look(declareStruct(scope, 'made')),
          'return made;',
        ]
      : [leave.returning(result)]),
  ];
  return [
    `${cType(signature.returns)} ${name}(${declared}) {`,
    signature.onOneLine ? body.join(' ') : body.join('\n'),
    '}',
    `${cType(signature.returns)} (*volatile ${name}_pointer)(${types}) = ${name};`,
  ].join('\n');
};

const writeProgram = (
  { functions, main, exitCode }: RandomProgram,
  looks: Look[] | null
): string => {
  const callable = functions.map((signature, i) => ({ name: `f${i}`, signature }));
  const mainScope: Scope = {
    ...GLOBALS,
    locals: {},
    blocks: [[]],
    callable,
    inLoop: false,
    leave: { returning: (value) => `return ${as('int', value)} & 127;`, label: 'out' },
  };
  return [
    PRELUDE,
    ...(looks ? [PRINT_HEAP] : []),
    ...functions.map((signature, i) => writeFunction(signature, i, callable.slice(0, i), looks)),
    'int main(void) {',
    '{',
    ...createWriter('main', looks).block(main, mainScope),
    '}',
    'out:',
    'printf("%d %.9g %lld %llu", counter, shown(ratio), table[1], total);',
    mainScope.leave.returning(write(exitCode, mainScope)),
    '}',
    '',
  ].join('\n');
};

/** The program as C. */
export const sourceOf = (program: RandomProgram) => writeProgram(program, null);

/** The program as C, printing its variables before each statement and at the end of each block. */
export const sourceWithLooks = (program: RandomProgram) => {
  const looks: Look[] = [];
  return { source: writeProgram(program, looks), looks };
};
