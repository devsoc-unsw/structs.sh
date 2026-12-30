// Rendered-text analysis for the concise-ui-copy lint rule: which static texts
// a JSX node can render. Conditions are taken as independent of each other, so
// write either/or copy as one ternary, not as `{ok && ...}{!ok && ...}`.

const EXEMPT_CONTAINERS = new Set(['details', 'article']);
// Phrasing elements whose text reads as part of the surrounding sentence.
const INLINE_ELEMENTS = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var']);
// Separates text that never reads as one phrase (block children, `${...}`, unknown values).
// A control character, so ordinary line breaks in JSX text stay plain whitespace.
const BREAK = '\0';
// Renderings kept for one node, so many ternaries can't multiply.
const MAX_VARIANTS = 16;
const SR_ONLY_TOKEN = /^(?:sr[-_]?only|visually[-_]?hidden)$/i;
const NARRATION_PATTERNS = [
  /\b(?:tap or click|click or tap)\b/i,
  /\bpress\s+(?:enter|space|tab|escape)\b/i,
  /\byou have\s+\d+\s+(?:tries|attempts)\b/i,
];

export const elementName = (node) => (node?.type === 'JSXElement' && node.openingElement.name.type === 'JSXIdentifier' ? node.openingElement.name.name : null);

const hasSrOnlyToken = (text) => text.split(/\s+/).some((token) => SR_ONLY_TOKEN.test(token));

// True only when the class expression always applies a screen-reader-only class.
function alwaysSrOnly(expr) {
  switch (expr?.type) {
    case 'Literal':
      return typeof expr.value === 'string' && hasSrOnlyToken(expr.value);
    case 'TemplateLiteral':
      // Static parts only; a token touching `${...}` is not a whole class name.
      return expr.quasis.some((quasi, index) => {
        const tokens = (quasi.value.cooked ?? quasi.value.raw).split(/\s+/);
        return tokens.some((token, i) => {
          const glued = (i === 0 && index > 0) || (i === tokens.length - 1 && !quasi.tail);
          return !glued && SR_ONLY_TOKEN.test(token);
        });
      });
    case 'Identifier':
      return SR_ONLY_TOKEN.test(expr.name);
    case 'MemberExpression': {
      const { property } = expr;
      const name = expr.computed ? (property.type === 'Literal' ? property.value : null) : property.name;
      return typeof name === 'string' && SR_ONLY_TOKEN.test(name);
    }
    case 'ConditionalExpression':
      return alwaysSrOnly(expr.consequent) && alwaysSrOnly(expr.alternate);
    case 'LogicalExpression':
      return expr.operator !== '&&' && alwaysSrOnly(expr.left) && alwaysSrOnly(expr.right);
    default:
      return false;
  }
}

function isSrOnly(element) {
  // The last of className or a {...spread} wins, and a spread may set any class.
  let value = null;
  for (const attr of element.openingElement.attributes) {
    if (attr.type === 'JSXSpreadAttribute') value = null;
    else if (attr.name.type === 'JSXIdentifier' && attr.name.name === 'className') value = attr.value;
  }
  if (!value) return false;
  return alwaysSrOnly(value.type === 'JSXExpressionContainer' ? value.expression : value);
}

const isExemptSelf = (element) => EXEMPT_CONTAINERS.has(elementName(element)) || isSrOnly(element);

// Copy in <details>/<article>, or hidden from sighted users, is not checked.
export function isExempt(node) {
  for (let current = node; current; current = current.parent) {
    if (current.type === 'JSXElement' && isExemptSelf(current)) return true;
  }
  return false;
}

const isInline = (element) => INLINE_ELEMENTS.has(elementName(element)) && !isExemptSelf(element);

const collapse = (text) => text.replace(/\s+/g, ' ').trim();
export const wordCount = (text) => (text ? text.split(' ').length : 0);
export const sentenceCount = (text) => (text.replace(/\b(?:e\.g|i\.e)\./gi, '').match(/[.!?]+["'”’)\]]*(?=\s|$)/g) ?? []).length;
export const flatText = (text) => collapse(text.replaceAll(BREAK, ' '));
// Narrating phrases, checked one BREAK-separated segment at a time.
const narrationIn = (text) =>
  text
    .split(BREAK)
    .map(collapse)
    .flatMap((segment) => NARRATION_PATTERNS.map((pattern) => pattern.exec(segment)?.[0]).filter(Boolean));

// A shorter alternative may be the only one with too many sentences or
// narration. Keep an example of each before filling the budget by word count.
const either = (texts) => {
  const unique = [...new Set(texts)];
  if (unique.length <= MAX_VARIANTS) return unique;
  const ranked = unique.map((text) => {
    const flat = flatText(text);
    return { text, words: wordCount(flat), sentences: sentenceCount(flat) };
  }).sort((a, b) => b.words - a.words);
  const mostSentences = ranked.reduce((best, row) => row.sentences > best.sentences ? row : best);
  const kept = new Set([mostSentences.text]);
  for (const pattern of NARRATION_PATTERNS) {
    const match = ranked.find(({ text }) => text.split(BREAK).some((part) => pattern.test(collapse(part))));
    if (match) kept.add(match.text);
  }
  for (const { text } of ranked) {
    if (kept.size >= MAX_VARIANTS) break;
    kept.add(text);
  }
  return [...kept];
};

// Possible renderings of an expression; `all` also reads non-inline elements.
function expressionVariants(expr, all) {
  switch (expr?.type) {
    case 'Literal':
      return [typeof expr.value === 'string' ? expr.value : BREAK];
    case 'TemplateLiteral':
      return [expr.quasis.map((quasi) => quasi.value.cooked ?? quasi.value.raw).join(BREAK)];
    case 'JSXElement':
      if (isSrOnly(expr)) return [''];
      return (all ? !EXEMPT_CONTAINERS.has(elementName(expr)) : isInline(expr)) ? staticVariants(expr, all) : [BREAK];
    case 'JSXFragment':
      return staticVariants(expr, all);
    case 'JSXEmptyExpression':
      return [''];
    case 'LogicalExpression':
      return either([...(expr.operator === '&&' ? [''] : expressionVariants(expr.left, all)), ...expressionVariants(expr.right, all)]);
    case 'ConditionalExpression':
      return either([...expressionVariants(expr.consequent, all), ...expressionVariants(expr.alternate, all)]);
    default:
      return [BREAK];
  }
}

const childVariants = (child, all) => {
  if (child.type === 'JSXText') return [child.value];
  return expressionVariants(child.type === 'JSXExpressionContainer' ? child.expression : child, all);
};

// Possible renderings of an element's children, skipping exempt ones.
// Block children become a BREAK unless `all` is set (used for word counts).
export function staticVariants(node, all = false) {
  return node.children.reduce((texts, child) => {
    const next = childVariants(child, all);
    return either(texts.flatMap((text) => next.map((more) => text + more)));
  }, ['']);
}

// Non-exempt inline child elements, looking through fragments and conditional expressions.
export function inlineChildren(node) {
  const found = [];
  const visit = (item) => {
    if (!item) return;
    if (item.type === 'JSXElement') {
      if (isInline(item)) found.push(item);
    } else if (item.type === 'JSXFragment') item.children.forEach(visit);
    else if (item.type === 'JSXExpressionContainer') visit(item.expression);
    else if (item.type === 'LogicalExpression') [item.left, item.right].forEach(visit);
    else if (item.type === 'ConditionalExpression') [item.consequent, item.alternate].forEach(visit);
  };
  node.children.forEach(visit);
  return found;
}

// Narrating phrases in a node's own inline text, across its renderings.
export const narrationPhrases = (node) => staticVariants(node).flatMap(narrationIn);
