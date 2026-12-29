import {
  as,
  declare,
  declareNumber,
  pick,
  type Scope,
  type Value,
  withStruct,
  write,
} from './expressionSource';
import { type Look, lookAt } from './programLooks';
import type { Statement } from './randomPrograms';
import {
  arrayLocal,
  numberLocal,
  pairLocal,
  pointerLocal,
  printVariables,
  textLocal,
} from './variablePrinting';

// Writes the statements of randomPrograms.ts as C, for programSource.ts.

const PRINTS = {
  integer: (value: Value) => `printf("%lld\\n", ${as('long long', value)});`,
  decimal: (value: Value) => `printf("%.9g ", shown(${value.c}));`,
  characters: (value: Value) => `putchar('a' + (${as('int', value)} & 15)); puts("");`,
  error: (value: Value) => `fprintf(stderr, "error %d\\n", ${as('int', value)});`,
};

const writeLeave = (
  { test, by, value }: Extract<Statement, { does: 'leave if' }>,
  scope: Scope
) => {
  const given = write(value, scope);
  const returns = scope.leave.returning(given);
  const how = {
    return: returns,
    break: scope.inLoop ? 'break;' : returns,
    continue: scope.inLoop ? 'continue;' : returns,
    goto: `goto ${scope.leave.label};`,
    exit: `exit(${as('int', given)} & 127);`,
    'dividing by zero': `note(${as('int', given)} / (counter - counter));`,
    aborting: 'abort();',
  }[by];
  return `if (${write(test, scope).c}) ${how}`;
};

/** Its function's numbers, not the globals or the fields of structs. */
const localNumbers = ({ locals, numbers }: Scope) =>
  numbers.map(({ c }) => c).filter((c) => c in locals);

/**
 * Writes the statements of one function. With `looks`, it prints the variables before each statement
 * and at the end of each block, and adds each place to them.
 */
export const createWriter = (functionName: string, looks: Look[] | null) => {
  let names = 0;
  const nextName = (prefix: string) => {
    names += 1;
    return `${prefix}${names}`;
  };

  const writer = {
    /** A line that prints the variables, if the program is to have them. */
    look({ blocks, locals }: Scope): string[] {
      if (looks === null) return [];
      looks.push(lookAt(functionName, blocks));
      return [printVariables(looks.length - 1, locals)];
    },

    array({ on, size, value }: Extract<Statement, { does: 'declare array' }>, scope: Scope) {
      const name = nextName('array');
      const count = nextName('count');
      const type = on === 'heap' ? 'int' : 'long long';
      const declared = {
        stack: [`long long ${name}[${size}];`],
        'variable-length': [`int ${count} = ${size};`, `long long ${name}[${count}];`],
        // The block after it makes realloc move it, so what it held has to be copied.
        heap: [
          `int *${name} = calloc(2, sizeof(int));`,
          `${name}[1] = 5;`,
          `void *after_${name} = malloc(8);`,
          `${name} = realloc(${name}, ${size + 30} * sizeof(int));`,
          `free(after_${name}); after_${name} = NULL;`,
          `note(${name}[0] + ${name}[1]);`,
        ],
      }[on];
      const lines = [
        ...declared,
        `for (int i = 0; i < ${size}; i++) ${name}[i] = ${as(type, write(value, scope))} + i;`,
      ];
      const known = {
        stack: () => declare(scope, name, arrayLocal('long long', size, name)),
        // The debugger doesn't list a variable-length array yet, so it isn't declared here.
        'variable-length': () => declare(scope, count, numberLocal('int', count)),
        heap: () =>
          declare(
            declare(scope, name, pointerLocal('int', name)),
            `after_${name}`,
            pointerLocal('void', `after_${name}`)
          ),
      }[on]();
      return { lines, scope: { ...known, arrays: [{ name, size }, ...scope.arrays] }, name };
    },

    loop({ how, times, body }: Extract<Statement, { does: 'loop' }>, scope: Scope): string[] {
      const i = nextName('i');
      const known = declareNumber({ ...scope, blocks: [[], ...scope.blocks] }, i, 'int');
      const inside = writer.block(body, { ...known, inLoop: true });
      const goesOn = `${i} < ${times} && fuel-- > 0`;
      switch (how) {
        case 'for':
          return [`for (int ${i} = 0; ${goesOn}; ${i}++) {`, ...inside, '}'];
        case 'while':
          return [`int ${i} = 0;`, `while (${goesOn}) {`, `${i}++;`, ...inside, '}'];
        case 'do':
          return [`int ${i} = 0;`, 'do {', `${i}++;`, ...inside, `} while (${goesOn});`];
        default:
          return how satisfies never;
      }
    },

    /** Writes a statement, and what the ones after it can use. `ends` goes at the end of its block. */
    statement(
      statement: Statement,
      scope: Scope
    ): { lines: string[]; scope: Scope; ends?: string } {
      const same = (...lines: string[]) => ({ lines, scope });
      switch (statement.does) {
        case 'evaluate':
          return same(`note(${write(statement.value, scope).c});`);
        case 'print':
          return same(PRINTS[statement.as](write(statement.value, scope)));
        case 'declare': {
          const { type, hides, value } = statement;
          const hideable = localNumbers(scope);
          if (hides === null || hideable.length === 0) {
            const name = nextName('n');
            return {
              lines: [`${type} ${name} = ${as(type, write(value, scope))};`],
              scope: declareNumber(scope, name, type),
            };
          }
          const name = pick(hideable, hides);
          const numbers = scope.numbers.filter(({ c }) => c !== name);
          const inside = { ...scope, numbers, blocks: [[], ...scope.blocks] };
          // In a block of its own, as the debugger shows it from the start of its block.
          return {
            lines: ['{', `${type} ${name} = ${as(type, write(value, inside))};`],
            scope: declareNumber(inside, name, type),
            ends: '}',
          };
        }
        case 'declare text': {
          const name = nextName('text');
          const { size, value } = statement;
          return {
            lines: [
              `char ${name}[${size + 1}] = "";`,
              `for (int i = 0; i < ${size}; i++) ${name}[i] = 'a' + ((${as('int', write(value, scope))} + i) & 15);`,
            ],
            scope: declare(scope, name, textLocal(size + 1, name)),
          };
        }
        case 'declare array': {
          const { name, ...written } = writer.array(statement, scope);
          return statement.on === 'heap' ? { ...written, ends: `free(${name});` } : written;
        }
        case 'declare struct': {
          const name = nextName('pair');
          const made = `make_pair(${write(statement.value, scope).c})`;
          if (statement.on === 'stack')
            return {
              lines: [`struct pair ${name} = ${made};`],
              scope: declare(withStruct(scope, name), name, pairLocal(name)),
            };
          return {
            lines: [`struct pair *${name} = new_pair();`, `*${name} = ${made};`],
            scope: declare(withStruct(scope, `*${name}`), name, pointerLocal('struct pair', name)),
            // If its memory were used again, the debugger would read a freed pair as whatever is there.
            ends: `free_pair(${name}); ${name} = NULL;`,
          };
        }
        case 'copy struct': {
          if (scope.structs.length === 0) return same(';');
          const [to, from] = [
            pick(scope.structs, statement.to),
            pick(scope.structs, statement.from),
          ];
          const size = 'sizeof(struct pair)';
          const copies = {
            '=': `${to} = ${from};`,
            memcpy: `memmove(&${to}, &${from}, ${size});`,
            memset: `memset(&${to}, 1, ${size});`,
          };
          return same(copies[statement.how]);
        }
        case 'change list':
          return same(
            statement.how === 'pop' ? 'pop();' : `push(${write(statement.value, scope).c});`
          );
        case 'read': {
          const name = nextName('typed');
          const read = {
            number: `scanf("%d", &${name});`,
            character: `${name} = getchar();`,
          }[statement.what];
          return {
            lines: [`int ${name} = 0;`, read],
            scope: declareNumber(scope, name, 'int'),
          };
        }
        case 'if':
          return same(
            `if (${write(statement.test, scope).c}) {`,
            ...writer.block(statement.yes, scope),
            '} else {',
            ...writer.block(statement.no, scope),
            '}'
          );
        case 'loop':
          return same('{', ...writer.loop(statement, scope), '}');
        case 'switch':
          return same(
            `switch (${as('unsigned', write(statement.on, scope))} % ${statement.cases.length + 1}) {`,
            ...statement.cases.flatMap(({ body, fallsThrough }, i) => [
              `case ${i}: {`,
              ...writer.block(body, scope),
              fallsThrough ? '}' : '} break;',
            ]),
            'default: counter++;',
            '}'
          );
        case 'leave if':
          return same(writeLeave(statement, scope));
        default:
          return statement satisfies never;
      }
    },

    block(statements: Statement[], outer: Scope): string[] {
      let scope: Scope = { ...outer, blocks: [[], ...outer.blocks] };
      const ends: string[] = [];
      const namesBefore = names;
      const lines = statements.flatMap((statement) => {
        const look = writer.look(scope);
        const written = writer.statement(statement, scope);
        scope = written.scope;
        if (written.ends) ends.unshift(written.ends);
        return [...look, ...written.lines];
      });
      // The next block uses the same names, as in one `for (int i ...)` after another.
      names = namesBefore;
      return [...lines, ...writer.look(scope), ...ends].map((line) => `  ${line}`);
    },
  };
  return writer;
};
