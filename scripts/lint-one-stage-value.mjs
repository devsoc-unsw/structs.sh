const NULLISH = new Set(['TSUndefinedKeyword', 'TSNullKeyword']);
const STAGE_KEY = /^(stage|status|phase|state)$/i;
const UNRESOLVED_STAGE_TYPE = /(?:Stage|Status|Phase)$/i;
const ESLINT_DISABLE_DIRECTIVE = /^\s*eslint-disable(?:-next-line|-line)?(?:\s+([\s\S]*))?$/;
const ESLINT_INLINE_CONFIG = /^\s*eslint\s+([\s\S]*)$/;
const INLINE_RULE_OFF =
  /(?:^|[,{])\s*['"]?(react-hooks\/exhaustive-deps|[^'",\s:]+\/no-exhaustive-deps-disable)['"]?\s*:\s*(?:\[\s*)?(?:['"]?off['"]?|0)(?=\s*(?:[,\]}]|$))/i;
const NO_EXHAUSTIVE_DEPS_MSG =
  'Do not suppress react-hooks/exhaustive-deps (or use a blanket eslint-disable); model the lifecycle explicitly with a state machine instead.';

function disablesExhaustiveDeps(commentValue) {
  const match = ESLINT_DISABLE_DIRECTIVE.exec(commentValue);
  if (match) {
    const rulesPart = (match[1] ?? '').split(/(?:^|\s)--(?:\s|$)/)[0].trim();
    if (!rulesPart) return true;
    return rulesPart.split(',').some((rule) => {
      const name = rule.trim();
      return name === 'react-hooks/exhaustive-deps' || name.endsWith('/no-exhaustive-deps-disable');
    });
  }
  const configMatch = ESLINT_INLINE_CONFIG.exec(commentValue);
  return Boolean(configMatch && INLINE_RULE_OFF.test(configMatch[1].split(/\s-{2,}\s/)[0]));
}

function unwrapType(type) {
  let current = type;
  while (current?.type === 'TSParenthesizedType') current = current.typeAnnotation;
  return current;
}

// What a type name declared in this file stands for: an alias's type, or the enum or interface itself. Only one
// step is followed and scopes are ignored: the first type with a name counts for the whole file.
function resolveType(type, types) {
  const t = unwrapType(type);
  return (t?.type === 'TSTypeReference' && t.typeName.type === 'Identifier' && types?.get(t.typeName.name)) || t;
}

function unionMembers(type, types) {
  const t = resolveType(type, types);
  return t?.type === 'TSUnionType' ? t.types.map(unwrapType) : [t];
}

const isStringLiteralType = (t) => t?.type === 'TSLiteralType' && t.literal?.type === 'Literal' && typeof t.literal.value === 'string';

function isBooleanTypeNode(type, types) {
  const members = unionMembers(type, types).filter((t) => !NULLISH.has(t?.type));
  return members.length > 0 && members.every((t) => t?.type === 'TSBooleanKeyword');
}

// Undefined when a member is declared in another file, so it can't be told.
function nullableType(type, types) {
  const members = unionMembers(type, types);
  if (members.some((t) => NULLISH.has(t?.type))) return true;
  return members.some((t) => t?.type === 'TSTypeReference') ? undefined : false;
}
const isNullableTypeNode = (type, types) => nullableType(type, types) === true;

// A string literal, or a local enum or union of string literals by name.
function isStageMember(type, types) {
  const t = resolveType(type, types);
  return t?.type === 'TSEnumDeclaration' || unionMembers(t).every(isStringLiteralType);
}

function isStageTypeNode(type, types) {
  const t = resolveType(type, types);
  if (t?.type === 'TSEnumDeclaration') return true;
  if (t?.type === 'TSTypeReference') return UNRESOLVED_STAGE_TYPE.test((t.typeName.right ?? t.typeName).name);
  const members = unionMembers(t);
  return members.length >= 2 && members.every((member) => isStageMember(member, types));
}

const isBooleanType = (annotation) => isBooleanTypeNode(annotation?.typeAnnotation);
const isBooleanLiteral = (node) => node?.type === 'Literal' && typeof node.value === 'boolean';
const isNullishInit = (node) => (node?.type === 'Literal' && node.value === null) || (node?.type === 'Identifier' && node.name === 'undefined');
const keyName = (key, sourceCode) => (key.type === 'Identifier' || key.type === 'PrivateIdentifier' ? key.name : key.type === 'Literal' ? String(key.value) : sourceCode.getText(key));
const isPropertySignature = (member) => member.type === 'TSPropertySignature';
const isClassProperty = (member) => member.type === 'PropertyDefinition' || member.type === 'TSAbstractPropertyDefinition';
const isBooleanSignature = (member) => isPropertySignature(member) && isBooleanType(member.typeAnnotation);
const isBooleanClassProperty = (member) => isClassProperty(member) && (member.typeAnnotation ? isBooleanType(member.typeAnnotation) : isBooleanLiteral(member.value));
const isNullableOrOptionalMember = (member, types) => member.optional === true || (member.typeAnnotation ? isNullableTypeNode(member.typeAnnotation.typeAnnotation, types) : isClassProperty(member) && isNullishInit(member.value));
const isBooleanDeclarator = (declarator) => declarator.id.type === 'Identifier' && (isBooleanType(declarator.id.typeAnnotation) || isBooleanLiteral(declarator.init));
const BOOLEAN_HOOKS = new Set(['useState', 'useRef']);
const hookName = (callee) => (callee.type === 'Identifier' ? callee.name : callee.type === 'MemberExpression' && !callee.computed && callee.object.type === 'Identifier' && callee.object.name === 'React' ? callee.property.name : undefined);
const isSyncFunction = (node) => (node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression') && !node.async;
const returnsBoolean = (node) => isSyncFunction(node) && (node.returnType ? isBooleanType(node.returnType) : node.expression && isBooleanLiteral(node.body));
const returnsNullable = (node) =>
  isSyncFunction(node) && (node.returnType ? isNullableTypeNode(node.returnType.typeAnnotation) : node.body?.type !== 'BlockStatement' ? isNullishInit(node.body) : node.body.body.some((stmt) => stmt.type === 'ReturnStatement' && isNullishInit(stmt.argument)));

function isBooleanHookCall(init, types) {
  if (init?.type !== 'CallExpression' || !BOOLEAN_HOOKS.has(hookName(init.callee))) return false;
  const typeArgument = (init.typeArguments ?? init.typeParameters)?.params[0];
  if (typeArgument) return isBooleanTypeNode(typeArgument, types);
  const [initial] = init.arguments;
  return isBooleanLiteral(initial) || (hookName(init.callee) === 'useState' && returnsBoolean(initial));
}

function isNullableUseStateCall(init, types) {
  if (init?.type !== 'CallExpression' || hookName(init.callee) !== 'useState') return false;
  const typeArgument = (init.typeArguments ?? init.typeParameters)?.params[0];
  const declared = typeArgument ? nullableType(typeArgument, types) : undefined;
  if (declared !== undefined) return declared;
  const [initial] = init.arguments;
  return isNullishInit(initial) || returnsNullable(initial);
}

function hookBindingName(declarator, allowArrayPattern) {
  const { id } = declarator;
  if (id.type === 'Identifier') return id.name;
  if (allowArrayPattern && id.type === 'ArrayPattern' && id.elements[0]?.type === 'Identifier') return id.elements[0].name;
  return undefined;
}

function booleanHookFlagName(declarator) {
  if (!isBooleanHookCall(declarator.init)) return undefined;
  return hookBindingName(declarator, hookName(declarator.init.callee) === 'useState');
}

function lifecycleHookEntry(declarator, types) {
  if (declarator.init?.type !== 'CallExpression' || hookName(declarator.init.callee) !== 'useState') return undefined;
  const name = hookBindingName(declarator, true);
  if (name === undefined) return undefined;
  if (isBooleanHookCall(declarator.init, types)) return { name, kind: 'boolean' };
  if (isNullableUseStateCall(declarator.init, types)) return { name, kind: 'nullable' };
  return undefined;
}

function flagName(declarator, kind) {
  if (kind === 'let' && isBooleanDeclarator(declarator)) return declarator.id.name;
  return booleanHookFlagName(declarator);
}

const SCOPES = new Set(['Program', 'BlockStatement', 'StaticBlock', 'SwitchStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement']);
const FUNCTION_SCOPES = new Set(['Program', 'FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

function enclosingNode(node, types) {
  let scope = node.parent;
  while (scope && !types.has(scope.type)) scope = scope.parent;
  return scope;
}

export const noExhaustiveDepsDisable = {
  meta: { type: 'problem', schema: [], messages: { noExhaustiveDepsDisable: NO_EXHAUSTIVE_DEPS_MSG } },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (disablesExhaustiveDeps(comment.value)) context.report({ loc: comment.loc, messageId: 'noExhaustiveDepsDisable' });
        }
      },
    };
  },
};

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'A thing that moves through stages keeps its stage in one value with a named type, not in several booleans that have to agree.' },
    messages: {
      looseFlags: '{{names}} are separate boolean flags that have to agree. Give the stage one value with a named type (for example a union of string literals).',
      flatStageWithNullables: '{{stage}} is paired with nullable/optional fields ({{fields}}). Move stage-specific fields into a discriminated union keyed on {{stage}} so impossible states cannot be represented.',
      mixedLifecycleHooks: '{{names}} are separate lifecycle useState hooks in the same scope. Combine them into one discriminated-union state machine with useReducer or useMachine.',
    },
    schema: [{ type: 'object', properties: { checkMultipleNullableStates: { type: 'boolean' } }, additionalProperties: false }],
  },
  create(context) {
    const { sourceCode } = context;
    const checkMultipleNullableStates = Boolean(context.options[0]?.checkMultipleNullableStates);
    const reportFlags = (node, names) => {
      if (names.length >= 2) context.report({ node, messageId: 'looseFlags', data: { names: names.join(', ') } });
    };
    const types = new Map();
    const declareType = (name, type) => {
      if (!types.has(name)) types.set(name, type);
    };
    const flatStageCandidates = [];
    const checkFlatStage = ({ node, members, isProperty }) => {
      const properties = members.filter(isProperty);
      const stageMember = properties.find(
        (member) => STAGE_KEY.test(keyName(member.key, sourceCode)) && isStageTypeNode(member.typeAnnotation?.typeAnnotation, types),
      );
      if (!stageMember) return;
      const nullableNames = properties
        .filter((member) => member !== stageMember && isNullableOrOptionalMember(member, types))
        .map((member) => keyName(member.key, sourceCode));
      if (nullableNames.length >= 2) {
        context.report({ node, messageId: 'flatStageWithNullables', data: { stage: keyName(stageMember.key, sourceCode), fields: nullableNames.join(', ') } });
      }
    };
    const checkMembers = (node, members, isBoolean, isProperty) => {
      reportFlags(node, members.filter(isBoolean).map((member) => keyName(member.key, sourceCode)));
      flatStageCandidates.push({ node, members, isProperty });
    };
    const checkClass = (node) => checkMembers(node, node.body.body, isBooleanClassProperty, isClassProperty);
    const flagsByScope = new Map();
    const lifecycleByFunction = new Map();
    return {
      TSTypeAliasDeclaration: (node) => declareType(node.id.name, unwrapType(node.typeAnnotation)),
      TSEnumDeclaration: (node) => declareType(node.id.name, node),
      TSInterfaceDeclaration(node) {
        declareType(node.id.name, node);
        checkMembers(node, node.body.body, isBooleanSignature, isPropertySignature);
      },
      TSTypeLiteral: (node) => checkMembers(node, node.members, isBooleanSignature, isPropertySignature),
      ClassDeclaration: checkClass,
      ClassExpression: checkClass,
      VariableDeclaration(node) {
        if (node.kind !== 'let' && node.kind !== 'const') return;
        const scope = enclosingNode(node, SCOPES);
        const fnScope = enclosingNode(node, FUNCTION_SCOPES);
        const flags = flagsByScope.get(scope) ?? [];
        const hooks = lifecycleByFunction.get(fnScope) ?? [];
        for (const declarator of node.declarations) {
          const name = flagName(declarator, node.kind);
          if (name !== undefined) flags.push({ name, declaration: node });
          hooks.push({ declarator, declaration: node });
        }
        flagsByScope.set(scope, flags);
        lifecycleByFunction.set(fnScope, hooks);
      },
      'Program:exit'() {
        for (const candidate of flatStageCandidates) checkFlatStage(candidate);
        const reportedLooseScopes = new Set();
        for (const [scope, flags] of flagsByScope.entries()) {
          if (flags.length >= 2) {
            reportFlags(flags[1].declaration, flags.map(({ name }) => name));
            reportedLooseScopes.add(scope);
          }
        }
        for (const [fnScope, declared] of lifecycleByFunction.entries()) {
          if (reportedLooseScopes.has(fnScope) || (fnScope?.body && reportedLooseScopes.has(fnScope.body))) continue;
          const hooks = declared.map(({ declarator, declaration }) => ({ ...lifecycleHookEntry(declarator, types), declaration })).filter(({ kind }) => kind);
          const boolCount = hooks.filter(({ kind }) => kind === 'boolean').length;
          const nullCount = hooks.filter(({ kind }) => kind === 'nullable').length;
          if ((boolCount >= 1 && nullCount >= 1) || (checkMultipleNullableStates && nullCount >= 2)) {
            context.report({ node: hooks[1].declaration, messageId: 'mixedLifecycleHooks', data: { names: hooks.map(({ name }) => name).join(', ') } });
          }
        }
      },
    };
  },
};
