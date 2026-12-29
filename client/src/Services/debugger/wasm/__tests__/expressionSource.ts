import type { Expression, NumberType, Operator, ProgramFunction } from './randomPrograms';
import { type Local, numberLocal, pairLocal } from './variablePrinting';

// Writes the expressions of randomPrograms.ts as C, for programSource.ts.

/** A piece of C with a number's value, and whether it's a float or double. */
export type Value = { c: string; decimal: boolean };

/** What a piece of C can use where it is. */
export type Scope = {
  /** Numbers it can read and change. */
  numbers: Value[];
  arrays: { name: string; size: number }[];
  structs: string[];
  callable: { name: string; signature: ProgramFunction }[];
  /** Its function's variables that are declared so far, by name. */
  locals: Record<string, Local>;
  /** The names each block it's in declares, innermost first, which grow as they're written. */
  blocks: string[][];
  inLoop: boolean;
  leave: { returning: (value: Value) => string; label: string };
};

const isDecimal = (type: NumberType) => type === 'float' || type === 'double';

export const numberCalled = (c: string, type: NumberType): Value => ({
  c,
  decimal: isDecimal(type),
});

/**
 * Converts a value to `type`. A decimal becomes a whole number in a call, as clang leaves a constant
 * that doesn't fit, such as (signed char)(double)128, uninitialised.
 */
export const as = (type: NumberType, { c, decimal }: Value) =>
  decimal && !isDecimal(type) ? `(${type})whole(${c})` : `(${type})(${c})`;

/** Adds a variable to the innermost block. */
export const declare = (scope: Scope, name: string, local: Local): Scope => {
  scope.blocks[0].push(name);
  return { ...scope, locals: { ...scope.locals, [name]: local } };
};

export const declareNumber = (scope: Scope, name: string, type: NumberType): Scope => {
  const declared = declare(scope, name, numberLocal(type, name));
  return { ...declared, numbers: [numberCalled(name, type), ...scope.numbers] };
};

export const pick = <T>(from: T[], which: number): T => from[which % from.length];

export const withStruct = (scope: Scope, struct: string): Scope => ({
  ...scope,
  numbers: [
    ...['c', 'l', 'in.s', 'a[2]'].map((field) => ({ c: `(${struct}).${field}`, decimal: false })),
    ...['d', 'in.f'].map((field) => ({ c: `(${struct}).${field}`, decimal: true })),
    ...scope.numbers,
  ],
  arrays: [{ name: `(${struct}).a`, size: 3 }, ...scope.arrays],
  structs: [struct, ...scope.structs],
});

/** Adds a struct to the innermost block. */
export const declareStruct = (scope: Scope, name: string): Scope =>
  declare(withStruct(scope, name), name, pairLocal(name));

const callOf = (scope: Scope, which: number, byPointer: boolean, given: Value[]): Value => {
  const argument = (index: number) => pick(given, index);
  const helpers: Value[] = [
    { c: `climb(${as('int', argument(0))} & 7, ${as('long long', argument(1))})`, decimal: false },
    {
      c: `sum(${given.length}, ${given.map((value) => as('double', value)).join(', ')})`,
      decimal: true,
    },
    { c: 'pop()', decimal: true },
  ];
  const index = which % (scope.callable.length * 3 + helpers.length);
  if (index >= scope.callable.length * 3) return helpers[index - scope.callable.length * 3];
  const { name, signature } = pick(scope.callable, index);
  const values = signature.parameters.map((type, i) =>
    type === 'struct' ? `make_pair(${argument(i).c})` : as(type, argument(i))
  );
  const call = `${name}${byPointer ? '_pointer' : ''}(${values.join(', ')})`;
  if (signature.returns === 'struct') return { c: `${call}.d`, decimal: true };
  if (signature.returns === 'void') return { c: `(${call}, 0)`, decimal: false };
  return numberCalled(call, signature.returns);
};

const writeBinary = (operator: Operator, left: Value, right: Value): Value => {
  const [leftInt, rightInt] = [as('int', left), as('int', right)];
  switch (operator) {
    case '+':
    case '-':
    case '*':
      return { c: `(${left.c} ${operator} ${right.c})`, decimal: left.decimal || right.decimal };
    case ',':
      return { c: `(${left.c}, ${right.c})`, decimal: right.decimal };
    case '/':
    case '%':
      return { c: `(${leftInt} ${operator} ((${rightInt} & 63) + 1))`, decimal: false };
    case '&':
    case '^':
    case '<<':
    case '>>':
      return { c: `(${leftInt} ${operator} (${rightInt} & 31))`, decimal: false };
    case '<':
    case '==':
    case '&&':
    case '||':
      return { c: `(${left.c} ${operator} ${right.c})`, decimal: false };
    default:
      return operator satisfies never;
  }
};

export const write = (value: Expression, scope: Scope): Value => {
  const inner = (part: Expression) => write(part, scope);
  switch (value.is) {
    case 'number':
      return { c: value.value < 0 ? `(${value.value})` : `${value.value}`, decimal: false };
    case 'variable':
      return pick(scope.numbers, value.which);
    case 'element': {
      const { name, size } = pick(scope.arrays, value.which);
      return { c: `${name}[${as('unsigned', inner(value.index))} % ${size}]`, decimal: false };
    }
    case 'binary':
      return writeBinary(value.operator, inner(value.left), inner(value.right));
    case 'choice': {
      const [yes, no] = [inner(value.yes), inner(value.no)];
      return {
        c: `(${inner(value.test).c} ? ${yes.c} : ${no.c})`,
        decimal: yes.decimal || no.decimal,
      };
    }
    case 'cast':
      return numberCalled(as(value.to, inner(value.of)), value.to);
    case 'assignment': {
      const { c, decimal } = pick(scope.numbers, value.which);
      const given = inner(value.value);
      const fitting = decimal ? given.c : as('long long', given);
      return { c: `(${c} ${value.operator} ${fitting})`, decimal };
    }
    case 'increment': {
      const { c, decimal } = pick(scope.numbers, value.which);
      return { c: `(${c}++)`, decimal };
    }
    case 'call':
      return callOf(scope, value.which, value.byPointer, value.given.map(inner));
    default:
      return value satisfies never;
  }
};
