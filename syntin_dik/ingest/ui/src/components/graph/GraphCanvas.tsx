import { forwardRef, useEffect, useImperativeHandle, useRef, ReactNode } from "react";
import { D3GraphRenderer } from "@graph/d3/D3GraphRenderer";
import type { FilteredGraph } from "@state/GraphDataState";
import type { NetworkNode } from "@types/api";

type GraphCanvasProps = {
  graph: FilteredGraph;
  highlightedNodeId: string | null;
  onHighlight: (node: NetworkNode | null) => void;
  children?: ReactNode;
};

export type GraphCanvasHandle = {
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
};

export const GraphCanvas = forwardRef<GraphCanvasHandle, GraphCanvasProps>(
  ({ graph, highlightedNodeId, onHighlight, children }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<D3GraphRenderer | null>(null);
    const nodeClickRef = useRef(onHighlight);

    useEffect(() => {
      nodeClickRef.current = onHighlight;
    }, [onHighlight]);

    useEffect(() => {
      if (!containerRef.current) {
        return;
      }
      const renderer = new D3GraphRenderer();
      renderer.initialise(containerRef.current, graph, {
        onNodeClick: (node) => nodeClickRef.current(node),
      });
      rendererRef.current = renderer;
      return () => {
        renderer.destroy();
        rendererRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      if (!rendererRef.current) {
        return;
      }
      rendererRef.current.update(graph);
      rendererRef.current.highlight(highlightedNodeId);
    }, [graph, highlightedNodeId]);

    useImperativeHandle(ref, () => ({
      zoomIn: () => rendererRef.current?.zoomIn(),
      zoomOut: () => rendererRef.current?.zoomOut(),
      resetZoom: () => rendererRef.current?.resetZoom(),
    }));

    return (
      <div ref={containerRef} className="graph-canvas">
        {children}
      </div>
    );
  },
);

GraphCanvas.displayName = "GraphCanvas";
