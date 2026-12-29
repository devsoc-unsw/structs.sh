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

const noExhaustiveDepsValid = [
  {
    name: 'noExhaustiveDepsDisable: // eslint-disable-next-line no-console -- react-hooks/exhaustive-deps remains enabled (rule name only in -- explanation) must pass with 0 errors',
    code: lines('// eslint-disable-next-line no-console -- react-hooks/exhaustive-deps remains enabled', "console.log('ok');"),
  },
  {
    name: 'noExhaustiveDepsDisable: ordinary prose comment mentioning eslint-disable and react-hooks/exhaustive-deps (not a directive) must pass with 0 errors',
    code: lines('// Note: never use eslint-disable for react-hooks/exhaustive-deps here', 'const x = 1;'),
  },
  {
    name: 'noExhaustiveDepsDisable: /* eslint-disable-next-line no-console -- keep react-hooks/exhaustive-deps active */ (rule name only in -- explanation) must pass with 0 errors',
    code: lines('/* eslint-disable-next-line no-console -- keep react-hooks/exhaustive-deps active */', "console.log('ok');"),
  },
  {
    name: 'noExhaustiveDepsDisable: specific unrelated disable // eslint-disable-next-line no-console -- temporary must pass with 0 errors',
    code: lines('// eslint-disable-next-line no-console -- temporary', 'const x = 1;'),
  },
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint "react-hooks/exhaustive-deps": "error" */ enabling the rule must pass with 0 errors',
    code: lines('/* eslint "react-hooks/exhaustive-deps": "error" */', 'const x = 1;'),
  },
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint "no-console": "off" */ disabling an unrelated rule must pass with 0 errors',
    code: lines('/* eslint "no-console": "off" */', "console.log('ok');"),
  },
];

const noExhaustiveDepsInvalid = [
  {
    name: 'noExhaustiveDepsDisable: // eslint-disable-next-line no-console, react-hooks/exhaustive-deps -- reason disables exhaustive-deps before -- and must report noExhaustiveDepsDisable',
    code: lines('// eslint-disable-next-line no-console, react-hooks/exhaustive-deps -- reason', "console.log('ok');"),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: /* eslint-disable react-hooks/exhaustive-deps */ block directive must report noExhaustiveDepsDisable',
    code: lines('/* eslint-disable react-hooks/exhaustive-deps */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: // eslint-disable-line react-hooks/exhaustive-deps trailing line directive must report noExhaustiveDepsDisable',
    code: 'const x = 1; // eslint-disable-line react-hooks/exhaustive-deps',
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: blanket /* eslint-disable */ without rule list disables exhaustive-deps and must report noExhaustiveDepsDisable',
    code: lines('/* eslint-disable */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: blanket // eslint-disable-next-line without rule list disables exhaustive-deps and must report noExhaustiveDepsDisable',
    code: lines('// eslint-disable-next-line', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: blanket // eslint-disable-next-line -- temporary (only description, no rule list) must report noExhaustiveDepsDisable',
    code: lines('// eslint-disable-next-line -- temporary', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: blanket // eslint-disable-line without rule list must report noExhaustiveDepsDisable',
    code: 'const x = 1; // eslint-disable-line',
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint "react-hooks/exhaustive-deps": "off" */ rule-config comment must report noExhaustiveDepsDisable',
    code: lines('/* eslint "react-hooks/exhaustive-deps": "off" */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint "react-hooks/exhaustive-deps": "off" -- temporary */ is still off despite the -- description, so it must report noExhaustiveDepsDisable',
    code: lines('/* eslint "react-hooks/exhaustive-deps": "off" -- temporary */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint react-hooks/exhaustive-deps: 0 */ numeric-off rule-config comment must report noExhaustiveDepsDisable',
    code: lines('/* eslint react-hooks/exhaustive-deps: 0 */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint "react-hooks/exhaustive-deps": ["off"] */ array-off rule-config comment must report noExhaustiveDepsDisable',
    code: lines('/* eslint "react-hooks/exhaustive-deps": ["off"] */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: inline /* eslint "structs/no-exhaustive-deps-disable": "off", "react-hooks/exhaustive-deps": 0 */ must report noExhaustiveDepsDisable',
    code: lines('/* eslint "structs/no-exhaustive-deps-disable": "off", "react-hooks/exhaustive-deps": 0 */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
];

const flatStageEdgeValid = [
  {
    name: "flatStageWithNullables: a union member whose stage is one literal ('open') may have 2 optional fields, and must pass with 0 errors",
    code: lines("type DialogState = { status: 'closed' } | { status: 'open'; draft?: string; error?: string };"),
  },
  {
    name: 'flatStageWithNullables: DialogProps with local discriminated object union DialogState and optional props must pass with 0 errors',
    code: lines(
      "type DialogState = { status: 'closed' } | { status: 'open'; draft: string };",
      'interface DialogProps { state: DialogState; className?: string; onClose?: () => void; }',
    ),
  },
  {
    name: 'flatStageWithNullables: DialogProps with imported unresolved *State machine type (DialogState) and optional props must pass with 0 errors',
    code: lines(
      "import type { DialogState } from './dialogMachine';",
      'interface DialogProps { state: DialogState; className?: string; onClose?: () => void; }',
    ),
  },
  {
    name: 'flatStageWithNullables: Props holding a local interface EditorState via state property with optional props must pass with 0 errors',
    code: lines(
      "interface EditorState { readonly mode: 'read' }",
      'interface Props { state: EditorState; className?: string; onSave?: () => void; }',
    ),
  },
  {
    name: 'flatStageWithNullables: outer discriminated-union object alias DialogState must NOT be poisoned by unrelated inner function string-literal alias',
    code: lines(
      "type DialogState = { status: 'closed' } | { status: 'open'; draft: string };",
      'interface DialogProps { state: DialogState; className?: string; onClose?: () => void; }',
      "function helper() { type DialogState = 'closed' | 'open'; return null; }",
    ),
  },
  {
    name: 'flatStageWithNullables: imported unresolved qualified Api.DialogState (*State suffix) must pass with 0 errors',
    code: lines(
      "import type * as Api from './api';",
      'interface Props { state: Api.DialogState; className?: string; onClose?: () => void; }',
    ),
  },
];

const flatStageEdgeInvalid = [
  {
    name: 'flatStageWithNullables: interface with local string-literal union alias FetchState on state + 2 optional fields must report flatStageWithNullables',
    code: lines(
      "type FetchState = 'idle' | 'loading' | 'done';",
      'interface Bad { state: FetchState; data?: string; error?: string; }',
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: outer scalar alias FetchState must NOT be shadowed by unrelated inner function alias type FetchState = string',
    code: lines(
      "type FetchState = 'idle' | 'ready';",
      'interface Bad { state: FetchState; data?: string; error?: string; }',
      'function helper() { type FetchState = string; return null; }',
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: fields typed by a nullable alias, type MaybeString = string | null, must report flatStageWithNullables',
    code: lines(
      'type MaybeString = string | null;',
      "interface Bad { stage: 'idle' | 'done'; data: MaybeString; error: MaybeString; }",
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: interface with local enum LoadStatus on status + 2 nullable fields must report flatStageWithNullables',
    code: lines(
      "enum LoadStatus { Idle = 'idle', Loading = 'loading' }",
      'interface Bad { status: LoadStatus; data: string | null; error: string | null; }',
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: interface with imported unresolved *Status type (FetchStatus) + 2 optional fields must report flatStageWithNullables',
    code: lines(
      "import type { FetchStatus } from './types';",
      'interface Bad { status: FetchStatus; data?: string; error?: string; }',
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: interface with imported unresolved *Stage type (LoadStage) + 2 optional fields must report flatStageWithNullables',
    code: lines(
      "import type { LoadStage } from './types';",
      'interface Bad { stage: LoadStage; data?: string; error?: string; }',
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: interface with imported unresolved *Phase type (RunPhase) + 2 optional fields must report flatStageWithNullables',
    code: lines(
      "import type { RunPhase } from './types';",
      'interface Bad { phase: RunPhase; data?: string; error?: string; }',
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: interface referencing local string-literal union alias LaterStage declared AFTER the interface must report flatStageWithNullables',
    code: lines(
      'interface Bad { state: LaterStage; data?: string; error?: string; }',
      "type LaterStage = 'idle' | 'ready';",
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: imported unresolved qualified Api.LoadStatus (*Status suffix) + 2 optional fields must report flatStageWithNullables',
    code: lines(
      "import type * as Api from './api';",
      'interface Bad { status: Api.LoadStatus; data?: string; error?: string; }',
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
];

const mixedHooksEdgeValid = [
  {
    name: 'mixedLifecycleHooks: useState(() => "initial") non-nullable lazy initializer paired with useState(false) must pass with 0 errors',
    code: lines(
      'function Search() {',
      '  const [open, setOpen] = useState(false);',
      "  const [query, setQuery] = useState(() => 'initial');",
      '  return [open, setOpen, query, setQuery];',
      '}',
    ),
  },
  {
    name: 'mixedLifecycleHooks: separate sibling components each having 1 useState (1 boolean, 1 nullable) must pass with 0 errors',
    code: lines(
      'function Toggle() {',
      '  const [open, setOpen] = useState(false);',
      '  return [open, setOpen];',
      '}',
      'function ErrorBanner() {',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [error, setError];',
      '}',
    ),
  },
  {
    name: 'mixedLifecycleHooks: nested helper component Child inside Parent must not mix hooks across function boundaries (0 errors)',
    code: lines(
      'function Parent() {',
      '  const [a, setA] = useState(false);',
      '  function Child() {',
      '    const [b, setB] = useState<string | null>(null);',
      '    return [b, setB];',
      '  }',
      '  return [a, setA, Child];',
      '}',
    ),
  },
];

const mixedHooksEdgeInvalid = [
  {
    name: 'mixedLifecycleHooks: lazy arrow initializer with nullable return type useState((): string | null => null) + useState(false) must report mixedLifecycleHooks',
    code: lines(
      'function Dialog() {',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState((): string | null => null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
  {
    name: 'mixedLifecycleHooks: lazy arrow initializer returning null literal useState(() => null) + useState(false) must report mixedLifecycleHooks',
    code: lines(
      'function Panel() {',
      '  const [loading, setLoading] = useState(false);',
      '  const [selected, setSelected] = useState(() => null);',
      '  return [loading, setLoading, selected, setSelected];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
  {
    name: 'mixedLifecycleHooks: lazy function expression initializer useState(function (): string | null { return null; }) + useState(false) must report mixedLifecycleHooks',
    code: lines(
      'function Form() {',
      '  const [saving, setSaving] = useState(false);',
      '  const [error, setError] = useState(function (): string | null {',
      '    return null;',
      '  });',
      '  return [saving, setSaving, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
  {
    name: 'mixedLifecycleHooks: useState(false) + useState<ErrorValue>(initialError) with type ErrorValue = string | null must report mixedLifecycleHooks',
    code: lines(
      'type ErrorValue = string | null;',
      'function Loader({ initialError }: { initialError: ErrorValue }) {',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState<ErrorValue>(initialError);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
  {
    name: 'mixedLifecycleHooks: useState<Flag>(false) with type Flag = boolean + nullable useState must report mixedLifecycleHooks',
    code: lines(
      'type Flag = boolean;',
      'function Loader({ initial }: { initial: Flag }) {',
      '  const [loading, setLoading] = useState<Flag>(initial);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
  {
    name: "flatStageWithNullables: status: 'idle' | RequestStatus with a local union RequestStatus + 2 optional fields must report flatStageWithNullables",
    code: lines(
      "type RequestStatus = 'loading' | 'success' | 'failed';",
      'interface Loader {',
      "  status: 'idle' | RequestStatus;",
      '  data?: string;',
      '  error?: string;',
      '}',
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: "flatStageWithNullables: status: 'idle' | RequestStatus with a local enum RequestStatus + 2 optional fields must report flatStageWithNullables",
    code: lines(
      'enum RequestStatus { Loading, Failed }',
      'interface Loader {',
      "  status: 'idle' | RequestStatus;",
      '  data?: string;',
      '  error?: string;',
      '}',
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'mixedLifecycleHooks: boolean useState at component top level + nullable useState inside nested unconditional block in same function must report mixedLifecycleHooks',
    code: lines(
      'function Loader() {',
      '  const [loading, setLoading] = useState(false);',
      '  {',
      '    const [error, setError] = useState<string | null>(null);',
      '    void error;',
      '    void setError;',
      '  }',
      '  return [loading, setLoading];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
];

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser },
  linterOptions: { reportUnusedDisableDirectives: 'off' },
});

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

if (loadError || !oneStageValue) {
  describe('one-stage-value (edge regressions)', () => {
    for (const { name } of [...flatStageEdgeValid, ...flatStageEdgeInvalid, ...mixedHooksEdgeValid, ...mixedHooksEdgeInvalid]) {
      it(name, () =>
        assert.fail(
          `could not load default export from scripts/lint-one-stage-value.mjs, so this case could not run: ${loadError?.message ?? 'default export is missing'}`,
        ),
      );
    }
  });
} else {
  ruleTester.run('one-stage-value (edge regressions)', oneStageValue, {
    valid: [...flatStageEdgeValid, ...mixedHooksEdgeValid],
    invalid: [...flatStageEdgeInvalid, ...mixedHooksEdgeInvalid],
  });
}

if (loadError || !noExhaustiveDepsDisable) {
  describe('no-exhaustive-deps-disable (edge regressions)', () => {
    for (const { name } of [...noExhaustiveDepsValid, ...noExhaustiveDepsInvalid]) {
      it(name, () =>
        assert.fail(
          `named export noExhaustiveDepsDisable is missing from scripts/lint-one-stage-value.mjs, so this case could not run: ${loadError?.message ?? 'export is undefined'}`,
        ),
      );
    }
  });
} else {
  describe('no-exhaustive-deps-disable (edge regressions)', () => {
    for (const { name, code } of noExhaustiveDepsValid) {
      it(name, () => {
        const messages = guardLinter.verify(code, guardConfig, { allowInlineConfig: false });
        assert.equal(
          messages.length,
          0,
          `${name}\n  expected 0 messages, got ${messages.length}: ${JSON.stringify(messages)}`,
        );
      });
    }
    for (const { name, code, errors } of noExhaustiveDepsInvalid) {
      it(name, () => {
        const messages = guardLinter.verify(code, guardConfig, { allowInlineConfig: false });
        assert.equal(
          messages.length,
          errors.length,
          `${name}\n  expected ${errors.length} error(s), got ${messages.length}: ${JSON.stringify(messages)}`,
        );
        assert.deepEqual(
          messages.map((message) => ({ messageId: message.messageId })),
          errors,
          `${name}\n  expected messageIds ${JSON.stringify(errors)}, got ${JSON.stringify(messages)}`,
        );
      });
    }
  });
}
