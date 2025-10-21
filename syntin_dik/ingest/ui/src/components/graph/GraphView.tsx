import { useCallback, useMemo, useRef } from "react";
import { GraphCanvas, GraphCanvasHandle } from "@components/graph/GraphCanvas";
import { GraphLegend } from "@components/graph/GraphLegend";
import { GraphFilters } from "@components/graph/GraphFilters";
import { GraphToolbar } from "@components/graph/GraphToolbar";
import { SelectionPanel } from "@components/graph/SelectionPanel";
import { useGraphData } from "@state/GraphDataState";

export const GraphView = () => {
  const {
    summary,
    filteredGraph,
    availableRecipes,
    activeRecipes,
    availableTenants,
    activeTenants,
    tenantColors,
    setActiveRecipes,
    setActiveTenants,
    showAnchors,
    setShowAnchors,
    highlightedNodeId,
    setHighlightedNode,
    setSelectedAsset,
  } = useGraphData();
  const canvasRef = useRef<GraphCanvasHandle | null>(null);

  const handleNodeClick = useCallback(
    (node) => {
      if (!node) {
        setHighlightedNode(null);
        return;
      }
      if (highlightedNodeId === node.id) {
        setHighlightedNode(null);
        return;
      }
      setHighlightedNode(node.id);
      if (node.type === "asset") {
        setSelectedAsset(node.id);
      }
    },
    [highlightedNodeId, setHighlightedNode, setSelectedAsset],
  );

  const handleZoomIn = useCallback(() => canvasRef.current?.zoomIn(), []);
  const handleZoomOut = useCallback(() => canvasRef.current?.zoomOut(), []);
  const handleZoomReset = useCallback(() => canvasRef.current?.resetZoom(), []);

  const overlayRecipes = useMemo(() => availableRecipes.slice().sort(), [availableRecipes]);

  if (filteredGraph.links.length === 0) {
    const message = filteredGraph.filteredOut
      ? "No edges match the selected filters. Enable a recipe or tenant to visualize connections."
      : "Graph edges will appear once ingestions have been processed.";
    return (
      <section className="view active">
        <div className="placeholder">
          <p>{message}</p>
        </div>
      </section>
    );
  }

  return (
    <section className="view active">
      <div className="graph-layout">
        <GraphCanvas ref={canvasRef} graph={filteredGraph} highlightedNodeId={highlightedNodeId} onHighlight={handleNodeClick}>
          <div className="graph-overlay">
            <GraphLegend recipes={overlayRecipes} tenantColors={tenantColors} />
            <GraphFilters
              availableRecipes={availableRecipes}
              activeRecipes={activeRecipes}
              availableTenants={availableTenants}
              activeTenants={activeTenants}
              onRecipesChange={setActiveRecipes}
              onTenantsChange={setActiveTenants}
              tenantColors={tenantColors}
            />
            <GraphToolbar
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onReset={handleZoomReset}
              showAnchors={showAnchors}
              onToggleAnchors={setShowAnchors}
            />
          </div>
        </GraphCanvas>
        <SelectionPanel selectedNodeId={highlightedNodeId} graph={filteredGraph} summary={summary} />
      </div>
    </section>
  );
};
