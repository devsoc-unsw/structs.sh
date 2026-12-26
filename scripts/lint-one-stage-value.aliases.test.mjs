import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Linter, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

let oneStageValue;
let noExhaustiveDepsDisable;
let loadError;
try {
  const mod = await import('./lint-one-stage-value.mjs');
  oneStageValue = mod.default;
  noExhaustiveDepsDisable = mod.noExhaustiveDepsDisable;
} catch (error) {
  loadError = error;
}

const lines = (...rows) => rows.join('\n');

const aliasConstituentValid = [
  {
    name: "flatStageWithNullables: type Count = number; type RunStage = Count | 'running' is not all string literals once resolved, so interface Bad { stage: RunStage; data?: string; error?: string } must pass with 0 errors",
    code: lines(
      'type Count = number;',
      "type RunStage = Count | 'running';",
      'interface Bad { stage: RunStage; data?: string; error?: string }',
    ),
  },
  {
    name: "flatStageWithNullables: type Idle = { kind: 'idle' }; type RunStage = Idle | 'running' mixes an object type into the union, so interface Bad { stage: RunStage; data?: string; error?: string } must pass with 0 errors",
    code: lines(
      "type Idle = { kind: 'idle' };",
      "type RunStage = Idle | 'running';",
      'interface Bad { stage: RunStage; data?: string; error?: string }',
    ),
  },
];

const aliasConstituentInvalid = [
  {
    name: "flatStageWithNullables (control): type RunStage = 'idle' | 'running' inline; interface Bad { stage: RunStage; data?: string; error?: string } reports stage with fields 'data, error'",
    code: lines("type RunStage = 'idle' | 'running';", 'interface Bad { stage: RunStage; data?: string; error?: string }'),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'stage', fields: 'data, error' } }],
  },
  {
    name: "flatStageWithNullables: type Idle = 'idle'; type RunStage = Idle | 'running' (alias member resolved to a string literal); interface Bad { stage: RunStage; data?: string; error?: string } must report stage with fields 'data, error'",
    code: lines(
      "type Idle = 'idle';",
      "type RunStage = Idle | 'running';",
      'interface Bad { stage: RunStage; data?: string; error?: string }',
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'stage', fields: 'data, error' } }],
  },
  {
    name: "flatStageWithNullables: three-level alias chain type A = 'a'; type B = A | 'b'; type C = B | 'c'; type S = { status: C; x?: number; y: string | null } must report status with fields 'x, y'",
    code: lines(
      "type A = 'a';",
      "type B = A | 'b';",
      "type C = B | 'c';",
      'type S = { status: C; x?: number; y: string | null };',
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'status', fields: 'x, y' } }],
  },
  {
    name: "flatStageWithNullables: alias member that is itself a union, type Waiting = 'idle' | 'paused'; type RunStage = Waiting | 'running'; class Runner { phase: RunStage = 'idle'; data?: string; error: string | null = null } must report phase with fields 'data, error'",
    code: lines(
      "type Waiting = 'idle' | 'paused';",
      "type RunStage = Waiting | 'running';",
      "class Runner { phase: RunStage = 'idle'; data?: string; error: string | null = null }",
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'phase', fields: 'data, error' } }],
  },
];

const typeParameterValid = [
  {
    name: "flatStageWithNullables: outer type State = 'idle' | 'ready' is shadowed by type parameter interface Props<State> { state: State; className?: string; onClose?: () => void }, so it must pass with 0 errors",
    code: lines(
      "type State = 'idle' | 'ready';",
      'interface Props<State> { state: State; className?: string; onClose?: () => void }',
    ),
  },
  {
    name: "flatStageWithNullables: outer type State = 'idle' | 'ready' is shadowed by type parameter type P<State> = { state: State; a?: string; b?: string }, so it must pass with 0 errors",
    code: lines("type State = 'idle' | 'ready';", 'type P<State> = { state: State; a?: string; b?: string };'),
  },
  {
    name: "flatStageWithNullables: outer type State = 'idle' | 'ready' is shadowed by type parameter class Store<State> { state!: State; a?: string; b: string | null = null }, so it must pass with 0 errors",
    code: lines("type State = 'idle' | 'ready';", 'class Store<State> { state!: State; a?: string; b: string | null = null }'),
  },
  {
    name: "flatStageWithNullables: type parameter named like a stage type (interface Props<LoadStatus> { status: LoadStatus; a?: string; b?: string }, with outer type LoadStatus = 'idle' | 'done') is a generic, not a stage, so it must pass with 0 errors",
    code: lines(
      "type LoadStatus = 'idle' | 'done';",
      'interface Props<LoadStatus> { status: LoadStatus; a?: string; b?: string }',
    ),
  },
];

const typeParameterInvalid = [
  {
    name: "flatStageWithNullables (control): no type parameter, so outer type State = 'idle' | 'ready' applies to interface Props { state: State; className?: string; onClose?: () => void } and reports state with fields 'className, onClose'",
    code: lines(
      "type State = 'idle' | 'ready';",
      'interface Props { state: State; className?: string; onClose?: () => void }',
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'state', fields: 'className, onClose' } }],
  },
  {
    name: "flatStageWithNullables (control): no type parameter, so outer type State = 'idle' | 'ready' applies to type P = { state: State; a?: string; b?: string } and reports state with fields 'a, b'",
    code: lines("type State = 'idle' | 'ready';", 'type P = { state: State; a?: string; b?: string };'),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'state', fields: 'a, b' } }],
  },
  {
    name: "flatStageWithNullables (control): no type parameter, so outer type State = 'idle' | 'ready' applies to class Store { state!: State; a?: string; b: string | null = null } and reports state with fields 'a, b'",
    code: lines("type State = 'idle' | 'ready';", 'class Store { state!: State; a?: string; b: string | null = null }'),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'state', fields: 'a, b' } }],
  },
  {
    name: "flatStageWithNullables: the type parameter only shadows inside its own declaration; interface Props<State> {...} next to interface Other { state: State; a?: string; b?: string } still resolves the outer type State = 'idle' | 'ready' for Other, reporting exactly once (on Other) with fields 'a, b'",
    code: lines(
      "type State = 'idle' | 'ready';",
      'interface Props<State> { state: State; className?: string; onClose?: () => void }',
      'interface Other { state: State; a?: string; b?: string }',
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'state', fields: 'a, b' }, line: 3 }],
  },
];

const aliasTypeArgumentValid = [
  {
    name: "mixedLifecycleHooks: type Name = string (non-nullable alias); useState(false) + useState<Name>('') in one component must pass with 0 errors",
    code: lines(
      'type Name = string;',
      'function Form() {',
      '  const [loading, setLoading] = useState(false);',
      "  const [name, setName] = useState<Name>('');",
      '  return [loading, setLoading, name, setName];',
      '}',
    ),
  },
  {
    name: 'mixedLifecycleHooks (control): type Count = number (non-nullable, non-boolean alias); useState<Count>(0) + one useState<string | null>(null), checkMultipleNullableStates off, is a single lifecycle hook and must pass with 0 errors',
    code: lines(
      'type Count = number;',
      'function Counter() {',
      '  const [count, setCount] = useState<Count>(0);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [count, setCount, error, setError];',
      '}',
    ),
  },
];

const aliasTypeArgumentInvalid = [
  {
    name: "mixedLifecycleHooks (control): inline useState(false) + useState<string | null>(null) in one component reports names 'loading, error'",
    code: lines(
      'function Form() {',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks: type ErrorValue = string | null (nullable alias); useState(false) + useState<ErrorValue>(null) in one component must report names 'loading, error'",
    code: lines(
      'type ErrorValue = string | null;',
      'function Form() {',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState<ErrorValue>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks: alias of an alias (type Err = string | null; type ErrorValue = Err); useState(false) + useState<ErrorValue>(null) must report names 'loading, error'",
    code: lines(
      'type Err = string | null;',
      'type ErrorValue = Err;',
      'function Form() {',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState<ErrorValue>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks: nullable alias declared inside the component (type ErrorValue = string | undefined); useState(false) + useState<ErrorValue>(undefined) must report names 'loading, error'",
    code: lines(
      'function Form() {',
      '  type ErrorValue = string | undefined;',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState<ErrorValue>(undefined);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks (control): inline useState<boolean>(false) + useState<string | null>(null) in one component reports names 'loading, error'",
    code: lines(
      'function Loader() {',
      '  const [loading, setLoading] = useState<boolean>(false);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks: type Flag = boolean; useState<Flag>(false) + useState<string | null>(null) in one component must report names 'loading, error' (the alias is a boolean flag)",
    code: lines(
      'type Flag = boolean;',
      'function Loader() {',
      '  const [loading, setLoading] = useState<Flag>(false);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
  {
    name: "mixedLifecycleHooks: type Flag = boolean | undefined; useState<Flag>(false) + useState<string | null>(null) in one component must report names 'loading, error' (the alias is a boolean flag)",
    code: lines(
      'type Flag = boolean | undefined;',
      'function Loader() {',
      '  const [loading, setLoading] = useState<Flag>(false);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks', data: { names: 'loading, error' } }],
  },
];

const flatStageAliasValid = [
  {
    name: "flatStageWithNullables (control): type Text = string (non-nullable alias); interface X { stage: 'a' | 'b'; data: Text; error: Text } has no nullable fields, so it must pass with 0 errors",
    code: lines('type Text = string;', "interface X { stage: 'a' | 'b'; data: Text; error: Text }"),
  },
];

const flatStageAliasInvalid = [
  {
    name: "flatStageWithNullables (control): inline interface Loader { stage: 'idle' | 'done'; data: string | null; error: string | null } reports stage with fields 'data, error'",
    code: "interface Loader { stage: 'idle' | 'done'; data: string | null; error: string | null }",
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'stage', fields: 'data, error' } }],
  },
  {
    name: "flatStageWithNullables: type MaybeString = string | null; interface Loader { stage: 'idle' | 'done'; data: MaybeString; error: MaybeString } must report stage with fields 'data, error'",
    code: lines('type MaybeString = string | null;', "interface Loader { stage: 'idle' | 'done'; data: MaybeString; error: MaybeString }"),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'stage', fields: 'data, error' } }],
  },
  {
    name: "flatStageWithNullables: class properties typed through a nullable alias, type MaybeString = string | null; class Loader { stage: 'idle' | 'done' = 'idle'; data: MaybeString = null; error: MaybeString = null } must report stage with fields 'data, error'",
    code: lines(
      'type MaybeString = string | null;',
      "class Loader { stage: 'idle' | 'done' = 'idle'; data: MaybeString = null; error: MaybeString = null }",
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'stage', fields: 'data, error' } }],
  },
  {
    name: "flatStageWithNullables: alias of a nullable alias, type Maybe = string | undefined; type MaybeString = Maybe; type Loader = { status: 'idle' | 'done'; data: MaybeString; error: MaybeString } must report status with fields 'data, error'",
    code: lines(
      'type Maybe = string | undefined;',
      'type MaybeString = Maybe;',
      "type Loader = { status: 'idle' | 'done'; data: MaybeString; error: MaybeString };",
    ),
    errors: [{ messageId: 'flatStageWithNullables', data: { stage: 'status', fields: 'data, error' } }],
  },
];

const noExhaustiveDepsValid = [
  {
    name: 'noExhaustiveDepsDisable (control): inline /* eslint no-console: "off" -- fine */ turns off an unrelated rule with a -- description, so it must pass with 0 errors',
    code: lines('/* eslint no-console: "off" -- fine */', "console.log('ok');"),
  },
];

const noExhaustiveDepsInvalid = [
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint "react-hooks/exhaustive-deps": "off" -- temporary */ still applies the config despite the -- description, so it must report noExhaustiveDepsDisable on line 1',
    code: lines('/* eslint "react-hooks/exhaustive-deps": "off" -- temporary */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable', line: 1 }],
  },
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint react-hooks/exhaustive-deps: 0 -- why */ (unquoted, numeric off, -- description) must report noExhaustiveDepsDisable on line 1',
    code: lines('/* eslint react-hooks/exhaustive-deps: 0 -- why */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable', line: 1 }],
  },
  {
    name: 'noExhaustiveDepsDisable (control): // eslint-disable-next-line react-hooks/exhaustive-deps -- reason must report noExhaustiveDepsDisable on line 1',
    code: lines('// eslint-disable-next-line react-hooks/exhaustive-deps -- reason', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable', line: 1 }],
  },
];

const valid = [...aliasConstituentValid, ...typeParameterValid, ...aliasTypeArgumentValid, ...flatStageAliasValid];
const invalid = [...aliasConstituentInvalid, ...typeParameterInvalid, ...aliasTypeArgumentInvalid, ...flatStageAliasInvalid];

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser },
  linterOptions: { reportUnusedDisableDirectives: 'off' },
});

if (loadError || !oneStageValue) {
  describe('one-stage-value (aliases and type parameters)', () => {
    for (const { name } of [...valid, ...invalid]) {
      it(name, () =>
        assert.fail(
          `could not load default export from scripts/lint-one-stage-value.mjs, so this case could not run: ${loadError?.message ?? 'default export is missing'}`,
        ),
      );
    }
  });
} else {
  ruleTester.run('one-stage-value (aliases and type parameters)', oneStageValue, { valid, invalid });
}

const guardLinter = new Linter();
const guardConfig = noExhaustiveDepsDisable
  ? [
      {
        languageOptions: { parser: tseslint.parser },
        plugins: { structs: { rules: { 'no-exhaustive-deps-disable': noExhaustiveDepsDisable } } },
        rules: { 'structs/no-exhaustive-deps-disable': 'error' },
      },
    ]
  : [];
const summarise = (messages) => JSON.stringify(messages.map(({ ruleId, messageId, line, message }) => ({ ruleId, messageId, line, message })));

describe('no-exhaustive-deps-disable (-- descriptions on inline configs)', () => {
  for (const { name, code } of noExhaustiveDepsValid) {
    it(name, () => {
      if (loadError || !noExhaustiveDepsDisable) {
        assert.fail(`named export noExhaustiveDepsDisable is missing from scripts/lint-one-stage-value.mjs, so this case could not run: ${loadError?.message ?? 'export is undefined'}`);
      }
      const messages = guardLinter.verify(code, guardConfig, { allowInlineConfig: false });
      assert.equal(messages.length, 0, `${name}\n  code: ${JSON.stringify(code)}\n  expected 0 messages, got ${messages.length}: ${summarise(messages)}`);
    });
  }
  for (const { name, code, errors } of noExhaustiveDepsInvalid) {
    it(name, () => {
      if (loadError || !noExhaustiveDepsDisable) {
        assert.fail(`named export noExhaustiveDepsDisable is missing from scripts/lint-one-stage-value.mjs, so this case could not run: ${loadError?.message ?? 'export is undefined'}`);
      }
      const messages = guardLinter.verify(code, guardConfig, { allowInlineConfig: false });
      assert.deepEqual(
        messages.map(({ messageId, line }) => ({ messageId, line })),
        errors,
        `${name}\n  code: ${JSON.stringify(code)}\n  expected ${JSON.stringify(errors)}, got ${messages.length} message(s): ${summarise(messages)}`,
      );
    });
  }
});
