// What /crumbs must show while it loads today's crumb (3a.1), as a pure
// reducer for loadExtractor.ts. The watch is away (off /crumbs), asking (a
// request was made and its answer has not come) or answered by a named reply
// (crumbReplies.ts). loadDifference compares it with what the page shows
// (crumbsPage.ts). The client's texts are written out here by hand, never
// imported from client/, so a change there is caught. Unit tested in Node.
import { replyNamed, type Notice, type Reply, type ServedCrumb } from './crumbReplies.ts';

/** The answers the API gave, by reply name, oldest first. An abandoned request gives none. */
export type Answers = readonly string[];

export type LoadWatch =
  /** Not on /crumbs; `requests` were made before. */
  | { status: 'away'; requests: number }
  /** A request was made; `before` answers had come when it was. The page must say it is loading. */
  | { status: 'asking'; request: number; before: number }
  | { status: 'answered'; request: number; reply: string };

export type LoadEvent =
  /** The page mounted: the first state on /crumbs after a load, a link or Back/Forward. */
  | { type: 'arrived'; answers: number }
  /** Try again was clicked. */
  | { type: 'retried'; answers: number }
  | { type: 'left' }
  /** All answers the page has had since it loaded. */
  | { type: 'answers'; answers: Answers };

export const AWAY: LoadWatch = { status: 'away', requests: 0 };

/** The reply a name asks for; throws on a name the replies do not know. */
function knownReply(name: string): Reply {
  const reply = replyNamed(name);
  if (reply === null) throw new Error(`Unknown crumbs reply "${name}": the fixture API and the spec no longer agree`);
  return reply;
}

export function loadTransition(state: LoadWatch, event: LoadEvent): LoadWatch {
  switch (event.type) {
    case 'arrived':
      return state.status === 'away' ? { status: 'asking', request: state.requests + 1, before: event.answers } : state;
    case 'retried':
      return state.status === 'answered' && knownReply(state.reply).view.kind === 'notice'
        ? { status: 'asking', request: state.request + 1, before: event.answers }
        : state;
    case 'left':
      return state.status === 'away' ? state : { status: 'away', requests: state.request };
    case 'answers': {
      if (state.status !== 'asking') return state;
      const found = event.answers.at(state.before);
      if (found === undefined) return state;
      knownReply(found);
      return { status: 'answered', request: state.request, reply: found };
    }
    default:
      return event satisfies never;
  }
}

/** What the page shows. */
export type SeenPage =
  | { kind: 'away' }
  | { kind: 'loading' }
  | { kind: 'notice'; text: string; canRetry: boolean }
  | {
    kind: 'crumb';
    eyebrow: string;
    title: string;
    rule: string;
    goal: string;
    triesLeft: string;
    slots: { value: string; locked: boolean }[] | null;
    start: string[] | null;
    target: string[] | null;
    targetTree: string[] | null;
  }
  /** /crumbs shows none of these, or more than one at once; `what` lists them. */
  | { kind: 'mixed'; what: string };

type SeenCrumb = Extract<SeenPage, { kind: 'crumb' }>;

export const NOTICE_TEXTS: Readonly<Record<Notice, string>> = {
  unavailable: 'Today’s crumb isn’t ready yet. Check back soon.',
  unreachable: 'Can’t reach the crumbs server right now. Check your connection and try again.',
  error: 'Couldn’t load today’s crumb. Try again in a moment.',
};

const passes = (count: number) => `${count} ${count === 1 ? 'pass' : 'passes'}`;

/** The template's name in the eyebrow, its title and its rule. */
function textsOf(crumb: ServedCrumb): [string, string, string] {
  switch (crumb.template) {
    case 'quicksort-most-comparisons':
      return ['Quicksort', 'Keep quicksort comparing', 'Make as many comparisons as you can. Leftmost number is always the pivot.'];
    case 'bubble-exact-passes':
      return ['Bubble sort', `Finish bubble sort in ${passes(crumb.targetPasses)}`, `Take exactly ${passes(crumb.targetPasses)}, then make as many swaps as you can.`];
    case 'insertion-beats-merge':
      return ['Insertion beats merge', 'Let insertion sort win', 'Make fewer comparisons than merge sort, then score more out-of-order pairs.'];
    case 'avl-most-rotations':
      return ['AVL tree', 'Keep the AVL tree spinning', 'Insert in order for as many rotations as you can. A double rotation counts as two.'];
    case 'bst-forced-order':
      return ['Forced order', 'Build the target BST', 'Insert in order to match the target tree, then make the longest increasing run you can.'];
    case 'upset-bst-beats-avl':
      return ['Upset', 'Let the BST win', "Pass fewer nodes than the AVL tree when inserting in order. Score the gap; rotations don't count."];
    case 'linked-list-index-drift':
      return ['Index drift', 'Rebuild the linked list', 'Turn start into the target list with insert and delete. Cost is operations + nodes walked; lower wins.'];
    default:
      return crumb satisfies never;
  }
}

/** The template's name, as the eyebrow and the shared text give it. */
export const templateNameOf = (crumb: ServedCrumb): string => textsOf(crumb)[0];

/** The eyebrow, title and rule a crumb must show. */
export function introOf(crumb: ServedCrumb): { eyebrow: string; title: string; rule: string } {
  const [name, title, rule] = textsOf(crumb);
  return { eyebrow: `Crumb #${crumb.number}${crumb.date ? ` · ${crumb.date}` : ''} · ${name}`, title, rule };
}

const show = (value: unknown): string => JSON.stringify(value);

/** The parts of a crumb page `crumb` must show, the target tree's keys sorted. */
function expectedParts(crumb: ServedCrumb): Omit<SeenCrumb, 'kind'> {
  const strings = (list: readonly number[]) => list.map(String);
  const shared = { ...introOf(crumb), goal: String(crumb.goal), triesLeft: '3' };
  if (crumb.template === 'linked-list-index-drift') {
    return { ...shared, slots: null, start: strings(crumb.start), target: strings(crumb.target), targetTree: null };
  }
  const fixed: readonly number[] = 'fixed' in crumb ? crumb.fixed : [];
  const slots = crumb.values.map((value, i) => ({ value: String(value), locked: fixed.includes(i) }));
  const targetTree = crumb.template === 'bst-forced-order' ? strings([...crumb.targetTree].sort((a, b) => a - b)) : null;
  return { ...shared, slots, start: null, target: null, targetTree };
}

/** The first part of a crumb page that differs from what `crumb` must show, or null. */
function crumbDifference(crumb: ServedCrumb, seen: SeenCrumb): string | null {
  const want = expectedParts(crumb);
  const got = { ...seen, targetTree: seen.targetTree && [...seen.targetTree].sort((a, b) => Number(a) - Number(b)) };
  const parts = ['eyebrow', 'title', 'rule', 'goal', 'triesLeft', 'slots', 'start', 'target', 'targetTree'] as const;
  for (const part of parts) {
    if (show(got[part]) !== show(want[part])) return `${part} is ${show(seen[part])}, not ${show(want[part])}`;
  }
  return null;
}

/** Null when the page shows what the watch says, else the first difference in words. */
export function loadDifference(watch: LoadWatch, seen: SeenPage): string | null {
  switch (watch.status) {
    case 'away':
      return seen.kind === 'away' ? null : `off /crumbs, yet the page shows ${seen.kind}`;
    case 'asking':
      return seen.kind === 'loading' ? null : `request ${watch.request} has no answer yet, so the page should say it is loading, not show ${seen.kind}`;
    case 'answered': {
      const { view } = knownReply(watch.reply);
      const where = `after ${watch.reply} (request ${watch.request})`;
      if (view.kind === 'notice') {
        const text = NOTICE_TEXTS[view.notice];
        if (seen.kind !== 'notice') return `${where} the page should show the ${view.notice} notice, not ${seen.kind}`;
        if (seen.text !== text) return `${where} the notice says ${show(seen.text)}, not ${show(text)}`;
        return seen.canRetry ? null : `${where} the notice has no Try again button`;
      }
      if (seen.kind !== 'crumb') return `${where} the page should show crumb #${view.crumb.number}, not ${seen.kind}`;
      const differs = crumbDifference(view.crumb, seen);
      return differs === null ? null : `${where}: ${differs}`;
    }
    default:
      return watch satisfies never;
  }
}
