import fc from 'fast-check';

// Random C programs for instrumentedPrograms.test.ts and recordedVariables.test.ts.
// programSource.ts writes them as C.
// Anything picked from a list, such as a variable, is a number: it picks from whatever is there.

export const NUMBER_TYPES = [
  '_Bool',
  'signed char',
  'unsigned char',
  'short',
  'unsigned short',
  'int',
  'unsigned',
  'long long',
  'unsigned long long',
  'float',
  'double',
] as const;
export type NumberType = (typeof NUMBER_TYPES)[number];

const OPERATORS = [
  '+',
  '-',
  '*',
  '<',
  '==',
  '&&',
  '||',
  ',',
  '/',
  '%',
  '&',
  '^',
  '<<',
  '>>',
] as const;
export type Operator = (typeof OPERATORS)[number];

export type Expression =
  | { is: 'number'; value: number }
  | { is: 'variable'; which: number }
  | { is: 'element'; which: number; index: Expression }
  | { is: 'binary'; operator: Operator; left: Expression; right: Expression }
  | { is: 'choice'; test: Expression; yes: Expression; no: Expression }
  | { is: 'cast'; to: NumberType; of: Expression }
  | { is: 'assignment'; which: number; operator: '=' | '+=' | '-='; value: Expression }
  | { is: 'increment'; which: number }
  | { is: 'call'; which: number; byPointer: boolean; given: Expression[] };

export type Statement =
  | { does: 'evaluate'; value: Expression }
  | { does: 'print'; as: 'integer' | 'decimal' | 'characters' | 'error'; value: Expression }
  /** It may take the name of another number, and hide it until the end of the block. */
  | { does: 'declare'; type: NumberType; hides: number | null; value: Expression }
  | { does: 'declare text'; size: number; value: Expression }
  | {
      does: 'declare array';
      on: 'stack' | 'variable-length' | 'heap';
      size: number;
      value: Expression;
    }
  | { does: 'declare struct'; on: 'stack' | 'heap'; value: Expression }
  | { does: 'copy struct'; how: '=' | 'memcpy' | 'memset'; from: number; to: number }
  | { does: 'change list'; how: 'push' | 'pop'; value: Expression }
  | { does: 'read'; what: 'number' | 'character' }
  | { does: 'if'; test: Expression; yes: Statement[]; no: Statement[] }
  | { does: 'loop'; how: 'for' | 'while' | 'do'; times: number; body: Statement[] }
  | { does: 'switch'; on: Expression; cases: { body: Statement[]; fallsThrough: boolean }[] }
  | {
      does: 'leave if';
      test: Expression;
      by: 'return' | 'break' | 'continue' | 'goto' | 'exit' | 'dividing by zero' | 'aborting';
      value: Expression;
    };

export type ProgramFunction = {
  parameters: (NumberType | 'struct')[];
  returns: NumberType | 'struct' | 'void';
  onOneLine: boolean;
  body: Statement[];
  result: Expression;
};

/** Each function may call the ones before it, and main may call them all. */
export type RandomProgram = {
  functions: ProgramFunction[];
  main: Statement[];
  exitCode: Expression;
};

const which = fc.nat({ max: 20 });
const numberType = fc.constantFrom(...NUMBER_TYPES);

/** One kind of expression, picked `weight` times as often as a kind of weight 1. */
const expressionOf = <K extends Expression['is'], F extends object>(
  weight: number,
  is: K,
  fields: { [Name in keyof F]: fc.Arbitrary<F[Name]> }
) => ({
  weight,
  arbitrary: fc
    .tuple(fc.constant({ is }), fc.record(fields))
    .map(([kind, rest]) => ({ ...kind, ...rest })),
});

const statementOf = <K extends Statement['does'], F extends object>(
  weight: number,
  does: K,
  fields: { [Name in keyof F]: fc.Arbitrary<F[Name]> }
) => ({
  weight,
  arbitrary: fc
    .tuple(fc.constant({ does }), fc.record(fields))
    .map(([kind, rest]) => ({ ...kind, ...rest })),
});

const { expression } = fc.letrec<{ expression: Expression }>((tie) => {
  const inner = tie('expression');
  return {
    expression: fc.oneof(
      { maxDepth: 3, depthSize: 'small' },
      expressionOf(2, 'number', {
        value: fc.oneof(fc.integer({ min: -9, max: 9 }), fc.integer()),
      }),
      expressionOf(5, 'variable', { which }),
      expressionOf(5, 'binary', {
        operator: fc.constantFrom(...OPERATORS),
        left: inner,
        right: inner,
      }),
      expressionOf(2, 'element', { which, index: inner }),
      expressionOf(1, 'choice', { test: inner, yes: inner, no: inner }),
      expressionOf(1, 'cast', { to: numberType, of: inner }),
      expressionOf(3, 'assignment', {
        which,
        operator: fc.constantFrom('=', '+=', '-='),
        value: inner,
      }),
      expressionOf(1, 'increment', { which }),
      expressionOf(4, 'call', {
        which,
        byPointer: fc.boolean(),
        given: fc.array(inner, { minLength: 1, maxLength: 3 }),
      })
    ),
  };
});

const { block } = fc.letrec<{ block: Statement[]; statement: Statement }>((tie) => ({
  block: fc.array(tie('statement'), {
    minLength: 1,
    maxLength: 5,
    size: 'max',
    depthIdentifier: 'block',
  }),
  statement: fc.oneof(
    { maxDepth: 3, depthIdentifier: 'block' },
    statementOf(4, 'evaluate', { value: expression }),
    statementOf(4, 'print', {
      as: fc.constantFrom('integer', 'decimal', 'characters', 'error'),
      value: expression,
    }),
    statementOf(4, 'declare', {
      type: numberType,
      hides: fc.option(which, { freq: 3 }),
      value: expression,
    }),
    statementOf(1, 'declare text', { size: fc.integer({ min: 1, max: 6 }), value: expression }),
    statementOf(3, 'declare array', {
      on: fc.constantFrom('stack', 'variable-length', 'heap'),
      size: fc.integer({ min: 1, max: 6 }),
      value: expression,
    }),
    statementOf(3, 'declare struct', {
      on: fc.constantFrom('stack', 'heap'),
      value: expression,
    }),
    statementOf(2, 'copy struct', {
      how: fc.constantFrom('=', 'memcpy', 'memset'),
      from: which,
      to: which,
    }),
    statementOf(2, 'change list', {
      how: fc.constantFrom('push', 'push', 'pop'),
      value: expression,
    }),
    statementOf(1, 'read', { what: fc.constantFrom('number', 'character') }),
    statementOf(2, 'leave if', {
      test: expression,
      by: fc.oneof(
        { weight: 6, arbitrary: fc.constantFrom('return', 'break', 'continue', 'goto') },
        { weight: 1, arbitrary: fc.constantFrom('exit', 'dividing by zero', 'aborting') }
      ),
      value: expression,
    }),
    statementOf(3, 'if', { test: expression, yes: tie('block'), no: tie('block') }),
    statementOf(3, 'loop', {
      how: fc.constantFrom('for', 'while', 'do'),
      times: fc.integer({ min: 1, max: 5 }),
      body: tie('block'),
    }),
    statementOf(1, 'switch', {
      on: expression,
      cases: fc.array(fc.record({ body: tie('block'), fallsThrough: fc.boolean() }), {
        minLength: 1,
        maxLength: 3,
      }),
    })
  ),
}));

const programFunction: fc.Arbitrary<ProgramFunction> = fc.record({
  parameters: fc.array(
    fc.oneof({ weight: 4, arbitrary: numberType }, fc.constant('struct' as const)),
    { maxLength: 4 }
  ),
  returns: fc.oneof(
    { weight: 4, arbitrary: numberType },
    fc.constantFrom('struct' as const, 'void' as const)
  ),
  onOneLine: fc.oneof({ weight: 4, arbitrary: fc.constant(false) }, fc.constant(true)),
  body: block,
  result: expression,
});

export const randomProgram: fc.Arbitrary<RandomProgram> = fc.record({
  functions: fc.array(programFunction, { maxLength: 4, size: 'max' }),
  main: fc.tuple(block, block).map((blocks) => blocks.flat()),
  exitCode: expression,
});

/** What's typed, and whether end-of-file follows it or the program is left waiting for more. */
export const randomInput = fc.record({
  text: fc
    .array(fc.constantFrom('7', '-12', 'x', '40000', ''), { maxLength: 4 })
    .map((lines) => lines.map((line) => `${line}\n`).join('')),
  eof: fc.boolean(),
});
