# Visualiser reuse

Automated lints enforce no `topic.slug` literal branches in shared visualiser code, no custom `*_MS`/`DURATION` constants in `visualiser-src/`, no topic-named CSS classes in `client/src/visualiser/`, no raw ARIA widget roles (use `@ui-sdk/react/*`), and theme tokens (no hardcoded hex in TS/TSX or new CSS). Follow these reuse rules too:

- **Build from existing parts** before drawing anything new:
  - Trees: `GraphicalBSTNode.from`, `BSTAnimationProducer`, `BSTInsertAnimationProducer.createNode`, `BSTDeleteAnimationProducer.freeNode`.
  - Arrays and pointers: `GraphicalSortsElement.from` / `.pointer`, `SortsAnimationProducer` (`highlightItem`, `highlightBoxes`, `swap`, `initialisePointer`, `movePointer`, `highlightPointer`, `hidePointers`).
  - Linked lists: `GraphicalLinkedListNode.from`, `drawPointerMarkers()`, `LinkedListAnimationProducer`.
  - Shared tokens: `common/settings.ts`, `common/constants.ts`, `canvasTheme`, and existing shell components (`Stage`, `Transport`, `Operations`, `DataActions`, `ZoomControls`, `CodePanel`).
- **Extend shared parts minimally** (add a parameter, lift a method, accept a structural type) instead of duplicating drawing or animation logic. Draw a new shape only when no existing visualiser has anything like it.
- **No one-visualiser features in shared shell code**: a feature on `AnimationProducer`, `CodePanel`, or `DataActions` applies to every topic or none.
- **Visual comparison**: verify visualiser UI changes side-by-side against an existing visualiser at the same theme and speed.
