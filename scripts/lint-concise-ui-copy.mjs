import { elementName, flatText, inlineChildren, isExempt, narrationPhrases, sentenceCount, staticVariants, wordCount } from './lint-concise-ui-copy-text.mjs';

const MAX_WORDS = 25;
const MAX_SENTENCES = 2;
const MAX_STACKED = 2;

// Wrappers that sit between a JSX parent and the JSX it renders.
const TRANSPARENT_PARENTS = new Set(['JSXExpressionContainer', 'LogicalExpression', 'ConditionalExpression']);

export default {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Interface copy stays short: no long paragraphs, no walls of stacked paragraphs, and no prose that narrates the controls.',
    },
    messages: {
      longParagraph: `This paragraph has {{words}} words and {{sentences}} sentences (limit ${MAX_WORDS} words, ${MAX_SENTENCES} sentences). Cut it down, or move the detail into a <details> element.`,
      stackedParagraphs: `More than ${MAX_STACKED} paragraphs are stacked here. Keep at most ${MAX_STACKED}, and move the rest into a <details> element.`,
      uiNarration: 'This copy narrates the interface ("{{phrase}}"). Let the control, icon or counter say it, or move keyboard help into a <details> element.',
    },
    schema: [],
  },
  create(context) {
    // Each rendered variant is checked; the longest one over the limit is reported.
    const checkParagraph = (node) => {
      const worst = staticVariants(node, true)
        .map(flatText)
        .map((text) => ({ words: wordCount(text), sentences: sentenceCount(text) }))
        .filter(({ words, sentences }) => words > MAX_WORDS || sentences > MAX_SENTENCES)
        .sort((a, b) => b.words - a.words || b.sentences - a.sentences)[0];
      if (worst) context.report({ node, messageId: 'longParagraph', data: worst });
    };

    // Report on the innermost element whose own text narrates the interface.
    // An inline child that matches the same phrase reports it instead.
    const checkNarration = (node) => {
      const fromChildren = new Set(inlineChildren(node).flatMap(narrationPhrases).map((p) => p.toLowerCase()));
      const phrase = narrationPhrases(node).find((p) => !fromChildren.has(p.toLowerCase()));
      if (phrase) context.report({ node, messageId: 'uiNarration', data: { phrase } });
    };

    // How many <p>s can show after `expr`, with `count` before it. Looks through
    // fragments and conditions but not into other elements. Each <p> past the
    // limit is reported.
    const countParagraphs = (count, expr) => {
      switch (expr?.type) {
        case 'JSXExpressionContainer':
          return countParagraphs(count, expr.expression);
        case 'JSXFragment':
          return expr.children.reduce(countParagraphs, count);
        case 'ConditionalExpression':
          return Math.max(countParagraphs(count, expr.consequent), countParagraphs(count, expr.alternate));
        case 'LogicalExpression':
          return Math.max(countParagraphs(count, expr.left), countParagraphs(count, expr.right));
        case 'JSXElement':
          if (elementName(expr) !== 'p' || isExempt(expr)) return count;
          if (count >= MAX_STACKED) context.report({ node: expr, messageId: 'stackedParagraphs' });
          return count + 1;
        default:
          return count;
      }
    };
    const checkStacked = (node) => node.children.reduce(countParagraphs, 0);

    return {
      JSXElement(node) {
        if (isExempt(node)) return;
        checkStacked(node);
        if (elementName(node) === 'p') checkParagraph(node);
        checkNarration(node);
      },
      JSXFragment(node) {
        let parent = node.parent;
        while (parent && TRANSPARENT_PARENTS.has(parent.type)) parent = parent.parent;
        // Fragments inside JSX are checked as part of the enclosing element or fragment.
        if (parent?.type === 'JSXElement' || parent?.type === 'JSXFragment' || isExempt(node)) return;
        checkStacked(node);
        checkNarration(node);
      },
    };
  },
};
