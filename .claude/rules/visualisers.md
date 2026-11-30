# Visualiser parts

This applies to every new visualiser, every new mode of an existing one, and
every rework, whether it animates from a Rust step log or from TypeScript, and
whoever does the work.

## Build from the parts that exist

A new visualiser should look and move like the others, so it's made from the
parts they already use. Before drawing anything, find the existing part for
each element and each motion:

| Need | Use |
|---|---|
| Tree nodes and edges | `GraphicalBSTNode.from(key)` (a `GenericGraphicalTreeNode`). Motion from `BSTAnimationProducer` (`highlightNode`, `unhighlightNode`, `updateNode`, `showLine`, `hideLine`), `BSTInsertAnimationProducer.createNode` and `BSTDeleteAnimationProducer.freeNode` |
| Array bars | `GraphicalSortsElement.from(value)` at sorting's positions (`getX`, `getCx`, `getY` in `sorting-visualiser/util/helpers.ts`). Motion from `SortsAnimationProducer` (`highlightItem`, `highlightBoxes`, `swap`) |
| A pointer under an array | `GraphicalSortsElement.pointer(index, colour)`, moved with `SortsAnimationProducer`'s `initialisePointer`, `movePointer`, `highlightPointer` and `hidePointers` (which takes any number of pointers) |
| List nodes, arrows, `curr` and `prev` | `GraphicalLinkedListNode.from(value)` for the nodes and arrows. `drawPointerMarkers()` (`linked-list-visualiser/data-structure/pointerMarkers.ts`) draws the `curr` and `prev` markers, and must run before `initialisePointer` uses them, as `GraphicalLinkedList` does. Motion from `LinkedListAnimationProducer` (`createNodeAt`, `initialisePointer`, `movePointerToNext`, `highlightRightNode`, `highlightNotRightNode`) |
| Sizes, strokes and text | `common/settings.ts` (`nodeStyle`, `textStyle`, `lineStyle`, `nodeWidth`) and `common/constants.ts` (`strokeWidth`, `nodeDiameter`, `markerLength`) |
| Colours | `canvasTheme` tokens only |
| Timing and easing | Whatever the reused part already does: svg.js's default `animate()` (400 ms), 400 ms node moves and edge fades, 500 ms `highlightNode` fades, 300 ms pointer moves, and sorting's instant `highlightItem`. No new duration constants |
| The page | `Stage`, `Transport`, `Operations`, `DataActions`, `ZoomControls` and `CodePanel` as they are. Under the code panel's "Code" heading, the narration line names the operation ("Insert 23"), as it does for every visualiser |

## When a part doesn't quite fit

- Change the shared part a little: add a parameter, move a method up into a
  base class so other producers can call it, or accept a structural type in
  place of a class. Every existing test still passes, and nothing an existing
  visualiser shows changes. For example, the hash table rebuild (#124) moved
  sorting's pointer methods up into `SortsAnimationProducer` and let
  `highlightItem` take any box-and-label item. The heap's plan for its step 2b
  moves `freeNode` from `BSTDeleteAnimationProducer` up into
  `BSTAnimationProducer`; that hasn't landed yet, so check what's on `dev`
  before calling a moved method.
- Draw something new only when no visualiser has anything like it, such as the
  hash table's tombstone or its `10 → 0` wrap arc. New parts still use the
  shared sizes, theme tokens and timings.

## Not allowed

- A canvas module of its own that draws, with its own shapes, sizes, fonts,
  curves or easing, something an existing part already draws.
- New duration constants (`FADE_MS`, `SLIDE_MS` and the like) for a motion an
  existing part already makes.
- Features in shared code that only one visualiser uses: `topic.slug === …`
  branches, CSS classes named after a topic, or fields on `AnimationProducer`,
  `RunnerInfo` or `CodePanel` that one producer fills in. A feature is added for
  every visualiser or for none, and that's agreed with the user first.
- Changing shared styles (the code panel's font, a colour, the stage's insets)
  so that one visualiser fits.

## Planning and checking

- The plan for any step that draws lists every drawn element and every motion,
  with the existing part it comes from. Each new part says why nothing existing
  fits, and the user agrees to it before it's built.
- Reviewers check this as item 12 of `review-branch`. A bespoke part with no
  agreed reason is a blocker.
- The screenshots or the PR video include an existing visualiser at the same
  speed and theme, next to the new one, so the two can be compared. They
  should look like one app.

## Why this rule exists

The first heap drawing step (#112) and the hash table v1 (#117) each drew and
animated their structure with code of their own. Neither felt like the other
visualisers. The heap step was thrown away to be redone on BST's and sorting's
parts, and the hash table was rebuilt on sorting's (#124).
