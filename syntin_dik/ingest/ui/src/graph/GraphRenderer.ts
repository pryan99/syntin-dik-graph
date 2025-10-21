import type { NetworkGraph, NetworkNode } from "@types/api";

export type GraphRendererOptions = {
  onNodeClick?: (node: NetworkNode | null) => void;
};

export interface GraphRenderer {
  initialise(canvas: HTMLElement, graph: NetworkGraph, options?: GraphRendererOptions): void;
  update(graph: NetworkGraph): void;
  highlight(nodeId: string | null): void;
  zoomIn(): void;
  zoomOut(): void;
  resetZoom(): void;
  destroy(): void;
}
