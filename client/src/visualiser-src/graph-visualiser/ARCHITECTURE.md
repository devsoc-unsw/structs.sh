# Graph visualiser

The editor adapts the DevSoc subcommittee's [graph visualiser](https://github.com/devsoc-unsw/structs.sh/pull/871).
Graph owns the undirected adjacency lists. GraphicalGraph exposes four operations
to VisualiserController and keeps one drawing per vertex and one line per
ordered pair of labels, smaller label first.

## Drawing and playback

GraphicalBSTNode.vertex creates the same circle and label as a tree node.
GraphicalGraph draws straight lines behind the vertices on the active canvas.
Both endpoints are trimmed at the rim. Vertex edits place the sorted labels
clockwise from the top around the origin. Edge edits leave those positions alone.

GraphAnimationProducer extends BSTAnimationProducer. It records the target
bounds before a layout step so Stage can fit the drawing. The circles, labels
and surviving lines move in the same step. Removed drawings stay in the SVG
at zero opacity for rewind. The model and drawing maps already represent the
finished operation, even when playback is paused.

## Snapshots

The snapshot starts with the vertex count and the labels, followed by endpoint
pairs. This preserves isolated vertices. A single zero represents an empty graph.
The share decoder validates the entire snapshot before GraphicalGraph replaces
the drawing. Loading and generating a graph draw the final layout immediately.
