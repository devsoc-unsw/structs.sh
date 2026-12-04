const KNOWN_TOPIC_SLUGS = new Set([
  'linked-lists',
  'binary-search-trees',
  'avl-trees',
  'sorting-algorithms',
  'hash-tables',
]);

const EQUALITY_OPS = new Set(['===', '!==', '==', '!=']);

const SNAKE_DURATION_NAME = /(?:_ms|_duration|duration_ms)$/i;
const CAMEL_DURATION_NAME =
  /^(?:duration|fade|slide|move|step|animation|transition)Ms$|(?:Duration|(?:Duration|Fade|Slide|Move|Step|Animation|Transition)Ms)$/;

function staticStringValue(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value?.cooked ?? node.quasis[0]?.value?.raw ?? null;
  }
  return null;
}

function isSlugMember(node) {
  const expr = node?.type === 'ChainExpression' ? node.expression : node;
  return (
    expr?.type === 'MemberExpression' &&
    !expr.computed &&
    expr.property?.type === 'Identifier' &&
    expr.property.name === 'slug'
  );
}

function isNumericLiteralExpr(node) {
  if (!node) return false;
  if (node.type === 'TSAsExpression' || node.type === 'TSSatisfiesExpression') {
    return isNumericLiteralExpr(node.expression);
  }
  if (node.type === 'Literal' && typeof node.value === 'number') return true;
  if (node.type === 'UnaryExpression' && (node.operator === '-' || node.operator === '+')) {
    return isNumericLiteralExpr(node.argument);
  }
  if (node.type === 'BinaryExpression') {
    return isNumericLiteralExpr(node.left) && isNumericLiteralExpr(node.right);
  }
  return false;
}

function isDurationName(name) {
  return SNAKE_DURATION_NAME.test(name) || CAMEL_DURATION_NAME.test(name);
}

export const noTopicSlugBranch = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      topicSlugBranch:
        'Do not branch on a visualiser topic slug in shared code. Put topic-specific behaviour in the topic or its producer instead.',
    },
  },
  create(context) {
    return {
      BinaryExpression(node) {
        if (!EQUALITY_OPS.has(node.operator)) return;
        const leftStr = staticStringValue(node.left);
        const rightStr = staticStringValue(node.right);
        const comparesSlugToLiteral =
          (isSlugMember(node.left) && rightStr !== null) ||
          (isSlugMember(node.right) && leftStr !== null);
        const comparesKnownSlug =
          (leftStr !== null && KNOWN_TOPIC_SLUGS.has(leftStr)) ||
          (rightStr !== null && KNOWN_TOPIC_SLUGS.has(rightStr));
        if (comparesSlugToLiteral || comparesKnownSlug) {
          context.report({ node, messageId: 'topicSlugBranch' });
        }
      },
      SwitchStatement(node) {
        if (!isSlugMember(node.discriminant)) return;
        const hasLiteralCase = node.cases.some(
          (switchCase) => switchCase.test !== null && staticStringValue(switchCase.test) !== null,
        );
        if (hasLiteralCase) {
          context.report({ node, messageId: 'topicSlugBranch' });
        }
      },
    };
  },
};

export const noVisualiserDurationConstants = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      durationConstant:
        'Do not define custom duration constant {{name}} in visualiser code. Reuse the existing visualiser animation timings instead.',
    },
  },
  create(context) {
    return {
      VariableDeclarator(node) {
        if (node.id?.type !== 'Identifier') return;
        if (!isDurationName(node.id.name)) return;
        if (!isNumericLiteralExpr(node.init)) return;
        context.report({
          node,
          messageId: 'durationConstant',
          data: { name: node.id.name },
        });
      },
    };
  },
};
