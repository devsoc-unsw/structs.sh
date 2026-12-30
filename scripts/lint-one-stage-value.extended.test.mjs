import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import oneStageValue, { noExhaustiveDepsDisable } from './lint-one-stage-value.mjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const lines = (...rows) => rows.join('\n');

const flatStageValid = [
  {
    name: 'flatStageWithNullables: proper discriminated union DialogState with status variants is valid',
    code: "type DialogState = { status: 'closed' } | { status: 'open'; draft: string } | { status: 'submitting'; requestId: number; pendingValues: number[] };",
  },
  {
    name: 'flatStageWithNullables: interface with stage tag and only 1 nullable property (error: string | null) is valid',
    code: "interface S { status: 'idle' | 'error'; error: string | null; count: number; }",
  },
  {
    name: 'flatStageWithNullables: type literal with stage tag and only 1 optional property (error?: string) is valid',
    code: "type S = { phase: 'a' | 'b'; error?: string; count: number };",
  },
  {
    name: 'flatStageWithNullables: class with stage tag and only 1 nullable field is valid',
    code: lines(
      'class Runner {',
      "  phase: 'idle' | 'running' = 'idle';",
      '  error: string | null = null;',
      '  count = 0;',
      '}',
    ),
  },
  {
    name: 'flatStageWithNullables: config interface using mode (not stage|status|phase|state) with optional/nullable fields is valid',
    code: 'interface FitOptions { mode: FitMode; minScale?: number; focus?: Bounds | null; }',
  },
  {
    name: 'flatStageWithNullables: interface whose state property is primitive string (not a union or named type) is valid',
    code: 'interface Row { state: string; a?: number; b?: number; }',
  },
  {
    name: 'flatStageWithNullables: interface whose stage property is primitive number (not a union or named type) is valid',
    code: 'interface Step { stage: number; a?: string; b: number | null; }',
  },
];

const flatStageInvalid = [
  {
    name: 'flatStageWithNullables: interface with string-literal union stage and 2 nullable properties reports flatStageWithNullables',
    code: "interface DialogState { stage: 'closed' | 'open' | 'submitting'; error: string | null; requestId: number | null; }",
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: type literal with named TSTypeReference status, optional data, and nullable error reports flatStageWithNullables',
    code: 'type FetchState = { status: FetchStatus; data?: Data; error: Error | null; };',
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: class with string-literal union phase and 2 nullable fields reports flatStageWithNullables',
    code: lines(
      'class Loader {',
      "  phase: 'idle' | 'loading' | 'done' = 'idle';",
      '  error: string | null = null;',
      '  result: number | null = null;',
      '}',
    ),
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: interface with uppercase STATE named type, T | undefined, and optional property reports flatStageWithNullables',
    code: 'interface RunInfo { STATE: RunStage; detail: string | undefined; retryAt?: number; }',
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
  {
    name: 'flatStageWithNullables: interface with named LoadDialogStage and 2 optional properties reports flatStageWithNullables',
    code: 'interface LoadDialog { stage: LoadDialogStage; draft?: string; pendingId?: number; }',
    errors: [{ messageId: 'flatStageWithNullables' }],
  },
];

const mixedHooksValid = [
  {
    name: 'mixedLifecycleHooks: 1 boolean useState + 1 non-nullable string useState is valid',
    code: lines(
      'function Filter() {',
      '  const [open, setOpen] = useState(false);',
      "  const [query, setQuery] = useState('');",
      '  return [open, setOpen, query, setQuery];',
      '}',
    ),
  },
  {
    name: 'mixedLifecycleHooks: 1 boolean useState + 1 non-nullable number useState is valid',
    code: lines(
      'function Pager() {',
      '  const [open, setOpen] = useState(false);',
      '  const [page, setPage] = useState(0);',
      '  return [open, setOpen, page, setPage];',
      '}',
    ),
  },
  {
    name: 'mixedLifecycleHooks: 2 nullable useState hooks are valid by default when checkMultipleNullableStates is omitted',
    code: lines(
      'function Fetcher() {',
      '  const [data, setData] = useState<Data | null>(null);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [data, setData, error, setError];',
      '}',
    ),
  },
  {
    name: 'mixedLifecycleHooks: 2 nullable useState hooks are valid when checkMultipleNullableStates is explicitly false',
    code: lines(
      'function Fetcher() {',
      '  const [data, setData] = useState<Data | null>(null);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [data, setData, error, setError];',
      '}',
    ),
    options: [{ checkMultipleNullableStates: false }],
  },
  {
    name: 'mixedLifecycleHooks: 1 nullable useState alongside non-nullable/non-boolean useState hooks is valid even with checkMultipleNullableStates: true',
    code: lines(
      'function Search() {',
      '  const [error, setError] = useState<string | null>(null);',
      "  const [query, setQuery] = useState('');",
      '  const [count, setCount] = useState(0);',
      '  return [error, setError, query, setQuery, count, setCount];',
      '}',
    ),
    options: [{ checkMultipleNullableStates: true }],
  },
  {
    name: 'mixedLifecycleHooks: useReducer alongside 1 nullable useState is valid with checkMultipleNullableStates: true',
    code: lines(
      'function Player() {',
      "  const [state, dispatch] = useReducer(reducer, { status: 'idle' });",
      '  const [notice, setNotice] = useState<string | null>(null);',
      '  return [state, dispatch, notice, setNotice];',
      '}',
    ),
    options: [{ checkMultipleNullableStates: true }],
  },
  {
    name: 'mixedLifecycleHooks: sibling components with 1 boolean useState in one and 1 nullable useState in the other are judged separately (default)',
    code: lines(
      'function Toggle() {',
      '  const [open, setOpen] = useState(false);',
      '  return [open, setOpen];',
      '}',
      'function Banner() {',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [error, setError];',
      '}',
    ),
  },
  {
    name: 'mixedLifecycleHooks: sibling components with 1 boolean useState and 1 nullable useState pass with checkMultipleNullableStates: true',
    code: lines(
      'function Toggle() {',
      '  const [open, setOpen] = useState(false);',
      '  return [open, setOpen];',
      '}',
      'function Banner() {',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [error, setError];',
      '}',
    ),
    options: [{ checkMultipleNullableStates: true }],
  },
  {
    name: 'mixedLifecycleHooks: sibling components each having 1 nullable useState pass with checkMultipleNullableStates: true',
    code: lines(
      'function PanelA() {',
      '  const [data, setData] = useState<Data | null>(null);',
      '  return [data, setData];',
      '}',
      'function PanelB() {',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [error, setError];',
      '}',
    ),
    options: [{ checkMultipleNullableStates: true }],
  },
];

const mixedHooksInvalid = [
  {
    name: 'mixedLifecycleHooks: useState(false) + useState<string | null>(null) in one component reports mixedLifecycleHooks',
    code: lines(
      'function Dialog() {',
      '  const [loading, setLoading] = useState(false);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
  {
    name: 'mixedLifecycleHooks: useState<boolean>(true) + useState<Data | undefined>(undefined) in arrow component reports mixedLifecycleHooks',
    code: lines(
      'const Loader = () => {',
      '  const [busy, setBusy] = useState<boolean>(true);',
      '  const [data, setData] = useState<Data | undefined>(undefined);',
      '  return [busy, setBusy, data, setData];',
      '};',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
  {
    name: 'mixedLifecycleHooks: useState(false) + useState(null) in one component reports mixedLifecycleHooks',
    code: lines(
      'function Picker() {',
      '  const [open, setOpen] = useState(false);',
      '  const [selected, setSelected] = useState(null);',
      '  return [open, setOpen, selected, setSelected];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
  {
    name: 'mixedLifecycleHooks: React.useState(false) + React.useState<string | null>(null) in one hook reports mixedLifecycleHooks',
    code: lines(
      'function useFetch() {',
      '  const [loading, setLoading] = React.useState(false);',
      '  const [error, setError] = React.useState<string | null>(null);',
      '  return [loading, setLoading, error, setError];',
      '}',
    ),
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
  {
    name: 'mixedLifecycleHooks: 2 nullable useState hooks with checkMultipleNullableStates: true reports mixedLifecycleHooks',
    code: lines(
      'function Fetcher() {',
      '  const [data, setData] = useState<Data | null>(null);',
      '  const [error, setError] = useState<string | null>(null);',
      '  return [data, setData, error, setError];',
      '}',
    ),
    options: [{ checkMultipleNullableStates: true }],
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
  {
    name: 'mixedLifecycleHooks: useState<Data | undefined>(undefined) + useState(null) with checkMultipleNullableStates: true reports mixedLifecycleHooks',
    code: lines(
      'const useSelection = () => {',
      '  const [item, setItem] = useState<Data | undefined>(undefined);',
      '  const [draft, setDraft] = useState(null);',
      '  return [item, setItem, draft, setDraft];',
      '};',
    ),
    options: [{ checkMultipleNullableStates: true }],
    errors: [{ messageId: 'mixedLifecycleHooks' }],
  },
];

const noExhaustiveDepsValid = [
  {
    name: 'noExhaustiveDepsDisable: disabling another rule (structs/one-stage-value) is valid',
    code: lines('// eslint-disable-next-line structs/one-stage-value -- independent toggles', 'const x = 1;'),
  },
  {
    name: 'noExhaustiveDepsDisable: block comment disabling another rule (no-console) is valid',
    code: lines('/* eslint-disable no-console */', "console.log('ok');"),
  },
  {
    name: 'noExhaustiveDepsDisable: regular line comment mentioning react-hooks/exhaustive-deps without eslint-disable is valid',
    code: lines('// react-hooks/exhaustive-deps is satisfied by keeping state in a reducer', 'const x = 1;'),
  },
  {
    name: 'noExhaustiveDepsDisable: regular block comment mentioning exhaustive-deps without eslint-disable is valid',
    code: lines('/* keep exhaustive-deps happy without disabling lint */', 'const x = 1;'),
  },
  {
    name: 'noExhaustiveDepsDisable: normal useEffect with no disable comments is valid',
    code: lines(
      'function Demo({ id }: { id: number }) {',
      '  useEffect(() => {',
      '    console.log(id);',
      '  }, [id]);',
      '  return null;',
      '}',
    ),
  },
];

const noExhaustiveDepsInvalid = [
  {
    name: 'noExhaustiveDepsDisable: // eslint-disable-next-line react-hooks/exhaustive-deps is reported',
    code: lines(
      'function Demo({ id }: { id: number }) {',
      '  useEffect(() => {',
      '    console.log(id);',
      '    // eslint-disable-next-line react-hooks/exhaustive-deps',
      '  }, []);',
      '}',
    ),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: // eslint-disable-line react-hooks/exhaustive-deps is reported',
    code: lines(
      'function Demo({ id }: { id: number }) {',
      '  useEffect(() => {',
      '    console.log(id);',
      '  }, []); // eslint-disable-line react-hooks/exhaustive-deps',
      '}',
    ),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: /* eslint-disable react-hooks/exhaustive-deps */ is reported',
    code: lines('/* eslint-disable react-hooks/exhaustive-deps */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: /* eslint-disable-next-line react-hooks/exhaustive-deps -- reason */ is reported',
    code: lines('/* eslint-disable-next-line react-hooks/exhaustive-deps -- legacy */', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
  {
    name: 'noExhaustiveDepsDisable: eslint-disable-next-line listing multiple rules including react-hooks/exhaustive-deps is reported',
    code: lines('// eslint-disable-next-line no-console, react-hooks/exhaustive-deps', 'const x = 1;'),
    errors: [{ messageId: 'noExhaustiveDepsDisable' }],
  },
];

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser },
  linterOptions: { reportUnusedDisableDirectives: 'off' },
});

ruleTester.run('one-stage-value (extended)', oneStageValue, {
  valid: [...flatStageValid, ...mixedHooksValid],
  invalid: [...flatStageInvalid, ...mixedHooksInvalid],
});

const noopRule = { create: () => ({}) };
const noExhaustiveDepsRuleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser },
  linterOptions: { reportUnusedDisableDirectives: 'off' },
  plugins: {
    'react-hooks': { rules: { 'exhaustive-deps': noopRule } },
    structs: { rules: { 'one-stage-value': noopRule } },
  },
});

noExhaustiveDepsRuleTester.run('no-exhaustive-deps-disable', noExhaustiveDepsDisable, {
  valid: noExhaustiveDepsValid,
  invalid: noExhaustiveDepsInvalid,
});
