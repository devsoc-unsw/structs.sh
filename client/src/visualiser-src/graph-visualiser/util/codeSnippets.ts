export const insertCodeSnippet = `void GraphInsertVertex(Graph g, Vertex v) {
    if (hasVertex(g, v)) return;
    AdjMapSet(g->adj, v, NULL);
    g->nV++;
}`;

export const deleteCodeSnippet = `void GraphRemoveVertex(Graph g, Vertex v) {
    while (AdjMapGet(g->adj, v) != NULL) {
        GraphRemoveEdge(g, v, firstNeighbour(g, v));
    }
    AdjMapRemove(g->adj, v);
    g->nV--;
}`;

export const addEdgeCodeSnippet = `void GraphInsertEdge(Graph g, Vertex v, Vertex w) {
    if (!GraphIsAdjacent(g, v, w)) {
        doInsertEdge(g->adj, v, w);
        doInsertEdge(g->adj, w, v);
        g->nE++;
    }
}`;

export const deleteEdgeCodeSnippet = `void GraphRemoveEdge(Graph g, Vertex v, Vertex w) {
    if (GraphIsAdjacent(g, v, w)) {
        doRemoveEdge(g->adj, v, w);
        doRemoveEdge(g->adj, w, v);
        g->nE--;
    }
}`;
