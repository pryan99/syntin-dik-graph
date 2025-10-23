import * as d3 from "d3";
import type { NetworkGraph, NetworkLink, NetworkNode } from "@types/api";
import type { GraphRenderer, GraphRendererOptions } from "../GraphRenderer";
import { toRecipeKey } from "@utils/format";
import { colorForRecipe } from "@graph/colors";

const ASSET_COLOR = "#0d9488";
const PERSON_COLOR = "#2563eb";
const BEHAVIOR_COLOR = "#f97316";
const LINK_COLOR = "#6366f1";
const BEHAVIOR_LINK_COLOR = "#fbbf24";

type InsetNodeDatum = {
  entry: { recipe: string; value: string };
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx?: number | null;
  fy?: number | null;
};

const recipeAbbreviation = (recipe: string) =>
  recipe
    .split(/[-_]/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase())
    .join("")
    .slice(0, 3);

const dikPreview = (value: string) => {
  if (value.length <= 6) {
    return value;
  }
  return `${value.slice(0, 4)}…${value.slice(-1)}`;
};

const isPersonNode = (node: NetworkNode) => node.type === "person";

const linkStroke = (link: NetworkLink & { type?: string }) => {
  const metadata = link.metadata || {};
  const linkType = link.type || link.link_type;
  if (linkType === "PERSON::behavior") {
    return BEHAVIOR_LINK_COLOR;
  }
  const primaryRecipe = toRecipeKey((metadata.recipe as string | undefined) ?? null);
  if (primaryRecipe) {
    return colorForRecipe(primaryRecipe);
  }
  const recipeList = Array.isArray(metadata.recipes) ? metadata.recipes : [];
  if (recipeList.length) {
    const fromList = toRecipeKey(recipeList[0] as string | undefined);
    if (fromList) {
      return colorForRecipe(fromList);
    }
  }
  return LINK_COLOR;
};

const nodeColor = (node: NetworkNode) => {
  const tinted = (node as NetworkNode & { color?: string }).color;
  if (tinted) {
    return tinted;
  }
  if (node.type === "asset") {
    return ASSET_COLOR;
  }
  if (node.type === "person") {
    return PERSON_COLOR;
  }
  if (node.type === "behavior") {
    return BEHAVIOR_COLOR;
  }
  return "#0f172a";
};

export class D3GraphRenderer implements GraphRenderer {
  private svg: d3.Selection<SVGSVGElement, unknown, null, undefined> | null = null;
  private container: d3.Selection<SVGGElement, unknown, null, undefined> | null = null;
  private zoom: d3.ZoomBehavior<Element, unknown> | null = null;
  private options: GraphRendererOptions | undefined;
  private nodeSelection:
    | d3.Selection<SVGGElement, NetworkNode & d3.SimulationNodeDatum, SVGGElement, unknown>
    | null = null;
  private linkSelection:
    | d3.Selection<SVGLineElement, NetworkLink & d3.SimulationLinkDatum<NetworkNode>, SVGGElement, unknown>
    | null = null;
  private simulation:
    | d3.Simulation<NetworkNode & d3.SimulationNodeDatum, NetworkLink & d3.SimulationLinkDatum<NetworkNode>>
    | null = null;
  private graph: NetworkGraph | null = null;
  private dimensions = { width: 900, height: 600 };
  private simulationNodes: (NetworkNode & d3.SimulationNodeDatum)[] = [];
  private insetSimulation: d3.Simulation<InsetNodeDatum, undefined> | null = null;
  private insetNodes: InsetNodeDatum[] = [];

  private nodeRadius(node: NetworkNode): number {
    if (node.type === "asset") {
      return 24;
    }
    if (node.type === "behavior") {
      return 18;
    }
    return 20;
  }

  initialise(canvas: HTMLElement, graph: NetworkGraph, options?: GraphRendererOptions): void {
    this.options = options;
    this.destroy();

    const width = canvas.clientWidth || 900;
    const height = canvas.clientHeight || 600;
    this.dimensions = { width, height };

    this.svg = d3
      .select(canvas)
      .append("svg")
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("preserveAspectRatio", "xMidYMid meet");

    this.svg.on("click", (event) => {
      if (event.target === this.svg?.node()) {
        this.options?.onNodeClick?.(null);
      }
    });

    this.container = this.svg.append("g");

    this.zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.25, 4])
      .on("zoom", (event) => {
        if (this.container) {
          this.container.attr("transform", event.transform);
        }
      });
    this.svg.call(this.zoom as never).on("dblclick.zoom", null);

    this.renderGraph(graph);
  }

  update(graph: NetworkGraph): void {
    this.renderGraph(graph);
  }

  highlight(nodeId: string | null): void {
    if (!this.nodeSelection || !this.linkSelection || !this.graph) {
      return;
    }

    if (!nodeId) {
      this.nodeSelection.classed("highlighted", false).classed("dimmed", false);
      this.linkSelection.classed("highlighted", false).classed("dimmed", false);
      this.clearDikOverlay();
      return;
    }

    const connected = new Set<string>();
    (this.graph.links || []).forEach((link) => {
      const sourceId = typeof link.source === "string" ? link.source : link.source?.id;
      const targetId = typeof link.target === "string" ? link.target : link.target?.id;
      if (sourceId === nodeId || targetId === nodeId) {
        if (sourceId) connected.add(sourceId);
        if (targetId) connected.add(targetId);
      }
    });

    this.nodeSelection
      .classed("highlighted", (d) => d.id === nodeId)
      .classed("dimmed", (d) => nodeId !== d.id && !connected.has(d.id));

    this.linkSelection
      .classed("highlighted", (d) => {
        const sourceId = typeof d.source === "object" ? d.source.id : (d.source as string);
        const targetId = typeof d.target === "object" ? d.target.id : (d.target as string);
        return sourceId === nodeId || targetId === nodeId;
      })
      .classed("dimmed", (d) => {
        const sourceId = typeof d.source === "object" ? d.source.id : (d.source as string);
        const targetId = typeof d.target === "object" ? d.target.id : (d.target as string);
        return sourceId !== nodeId && targetId !== nodeId;
      });

    this.renderDikOverlay(nodeId);
  }

  private clearDikOverlay(): void {
    if (!this.nodeSelection) {
      return;
    }
    this.nodeSelection.selectAll(".dik-inset").remove();
    this.nodeSelection
      .select("circle")
      .classed("dik-expanded", false)
      .attr("r", (d) => this.nodeRadius(d));

    if (this.insetSimulation) {
      this.insetSimulation.stop();
      this.insetSimulation = null;
    }
    this.insetNodes = [];

    if (this.simulation && this.simulationNodes.length) {
      this.simulationNodes.forEach((node) => {
        node.fx = undefined;
        node.fy = undefined;
      });
      this.simulation.alphaTarget(0).restart();
    }
  }

  destroy(): void {
    this.simulation?.stop();
    if (this.svg) {
      this.svg.remove();
    }
    this.svg = null;
    this.container = null;
    this.zoom = null;
    this.nodeSelection = null;
    this.linkSelection = null;
    this.simulation = null;
    this.graph = null;
    this.simulationNodes = [];
    this.insetSimulation = null;
    this.insetNodes = [];
  }

  private renderGraph(graph: NetworkGraph): void {
    if (!this.container) {
      return;
    }
    this.graph = graph;

    this.container.selectAll("*").remove();

    const nodes = (graph.nodes || []).map((node) => ({ ...node })) as (NetworkNode &
      d3.SimulationNodeDatum)[];
    const links = (graph.links || []).map((link) => ({
      ...link,
      source: typeof link.source === "object" ? link.source.id : link.source,
      target: typeof link.target === "object" ? link.target.id : link.target,
    })) as (NetworkLink & d3.SimulationLinkDatum<NetworkNode>)[];

    this.simulationNodes = nodes;

    this.linkSelection = this.container
      .append("g")
      .attr("stroke-linecap", "round")
      .attr("stroke-opacity", 0.7)
      .selectAll<SVGLineElement, typeof links[number]>("line")
      .data(links, (d: unknown) => (d as typeof links[number]).id ?? JSON.stringify(d))
      .join("line")
      .attr("class", "graph-link")
      .attr("stroke", (d) => linkStroke(d))
      .attr("stroke-width", 1.6);

    this.nodeSelection = this.container
      .append("g")
      .selectAll<SVGGElement, typeof nodes[number]>("g")
      .data(nodes, (d: unknown) => (d as typeof nodes[number]).id)
      .join("g")
      .attr("class", (d) => `graph-node ${d.type || "unknown"}`)
      .call(
        d3
          .drag<SVGGElement, typeof nodes[number]>()
          .on("start", (event, datum) => {
            if (!event.active && this.simulation) {
              this.simulation.alphaTarget(0.3).restart();
            }
            datum.fx = datum.x;
            datum.fy = datum.y;
          })
          .on("drag", (event, datum) => {
            datum.fx = event.x;
            datum.fy = event.y;
          })
          .on("end", (_, datum) => {
            if (this.simulation) {
              this.simulation.alphaTarget(0);
            }
            datum.fx = undefined;
            datum.fy = undefined;
          }),
      )
      .on("click", (event, datum) => {
        event.stopPropagation();
        this.options?.onNodeClick?.(datum);
      });

    this.nodeSelection
      .append("circle")
      .attr("r", (d) => this.nodeRadius(d))
      .attr("fill", (d) => nodeColor(d))
      .attr("stroke", "#0f172a")
      .attr("stroke-width", 1.5);

    this.nodeSelection
      .append("text")
      .attr("class", "graph-node-label")
      .attr("text-anchor", "middle")
      .attr("dy", (d) => {
        if (d.type === "asset") {
          return 28;
        }
        if (d.type === "behavior") {
          return 22;
        }
        return 24;
      })
      .attr("fill", "#0f172a")
      .attr("font-size", 12)
      .text((d) => d.label || d.id.slice(0, 18));

    this.simulation = d3
      .forceSimulation(nodes)
      .force(
        "link",
        d3
          .forceLink(nodes)
          .links(links)
          .id((node) => node.id)
          .distance(120)
          .strength(0.7),
      )
      .force("charge", d3.forceManyBody().strength(-240))
      .force("center", d3.forceCenter(450, 320))
      .force("collision", d3.forceCollide().radius((d) => (d.type === "asset" ? 30 : 24)));

    this.simulation.on("tick", () => {
      this.linkSelection
        ?.attr("x1", (d) => (d.source as NetworkNode & d3.SimulationNodeDatum).x ?? 0)
        .attr("y1", (d) => (d.source as NetworkNode & d3.SimulationNodeDatum).y ?? 0)
        .attr("x2", (d) => (d.target as NetworkNode & d3.SimulationNodeDatum).x ?? 0)
        .attr("y2", (d) => (d.target as NetworkNode & d3.SimulationNodeDatum).y ?? 0);

      this.nodeSelection?.attr(
        "transform",
        (d) => `translate(${d.x ?? 0}, ${d.y ?? 0})`,
      );

    });
  }

  private renderDikOverlay(nodeId: string | null): void {
    this.clearDikOverlay();

    if (!nodeId || !this.nodeSelection || !this.graph) {
      return;
    }

    const nodeData = this.graph.nodes.find((entry) => entry.id === nodeId) as
      | (NetworkNode & { dik_entries?: { recipe: string; value: string }[]; dik_count?: number })
      | undefined;

    if (!nodeData || !isPersonNode(nodeData) || !Array.isArray(nodeData.dik_entries) || !nodeData.dik_entries.length) {
      return;
    }

    const selected = this.nodeSelection.filter((d) => d.id === nodeId);
    if (!selected || selected.empty()) {
      return;
    }

    const baseRadius = this.nodeRadius(nodeData);
    const expandedRadius = baseRadius + 28;

    selected
      .select("circle")
      .attr("r", expandedRadius)
      .classed("dik-expanded", true);

    if (this.simulation && this.simulationNodes.length) {
      const datum = this.simulationNodes.find((entry) => entry.id === nodeId);
      if (datum) {
        datum.fx = datum.x;
        datum.fy = datum.y;
      }
      this.simulation.alphaTarget(0.1).restart();
    }

    if (this.insetSimulation) {
      this.insetSimulation.stop();
      this.insetSimulation = null;
    }

    const container = selected.append("g").attr("class", "dik-inset");
    const entries = [...nodeData.dik_entries];
    const angleStep = (Math.PI * 2) / Math.max(entries.length, 1);
    const insetRadius = Math.max(expandedRadius - 24, 16);
    const bubbleRadius = entries.length === 1 ? Math.max(expandedRadius - 16, 18) : 12;

    const innerNodes: InsetNodeDatum[] = entries.map((entry, index) => {
      const angle = angleStep * index;
      const radius = entries.length === 1 ? 0 : insetRadius;
      return {
        entry,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
        fx: null,
        fy: null,
      };
    });

    this.insetNodes = innerNodes;

    const linkPairs: Array<[number, number]> = [];
    for (let i = 0; i < innerNodes.length; i += 1) {
      for (let j = i + 1; j < innerNodes.length; j += 1) {
        linkPairs.push([i, j]);
      }
    }

    const linkLayer = container
      .append("g")
      .attr("class", "dik-inset-links")
      .selectAll<SVGLineElement, typeof linkPairs[number]>("line")
      .data(linkPairs)
      .enter()
      .append("line")
      .attr("class", "dik-inset-link");

    const nodeLayer = container
      .append("g")
      .attr("class", "dik-inset-nodes")
      .selectAll<SVGGElement, InsetNodeDatum>("g")
      .data(innerNodes)
      .enter()
      .append("g")
      .attr("class", "dik-inset-node");

    nodeLayer
      .append("circle")
      .attr("class", "dik-inset-circle")
      .attr("r", bubbleRadius)
      .attr("fill", (d) => colorForRecipe(d.entry.recipe));

    nodeLayer
      .append("text")
      .attr("class", "dik-inset-text")
      .attr("text-anchor", "middle")
      .attr("dy", "0.35em")
      .text((d) => recipeAbbreviation(d.entry.recipe || ""));

    nodeLayer.append("title").text((d) => `${d.entry.recipe}: ${d.entry.value}`);

    const movementRadius = Math.max(insetRadius - (bubbleRadius + 2), 6);
    const clampToCircle = (node: InsetNodeDatum) => {
      if (movementRadius <= 0) {
        node.x = 0;
        node.y = 0;
        return;
      }
      const distance = Math.hypot(node.x, node.y);
      if (distance > movementRadius) {
        const scale = movementRadius / distance;
        node.x *= scale;
        node.y *= scale;
      }
    };

    const updateLayout = () => {
      innerNodes.forEach(clampToCircle);

      linkLayer
        .attr("x1", ([i]) => innerNodes[i].x)
        .attr("y1", ([i]) => innerNodes[i].y)
        .attr("x2", ([, j]) => innerNodes[j].x)
        .attr("y2", ([, j]) => innerNodes[j].y);

      nodeLayer.attr("transform", (d) => `translate(${d.x}, ${d.y})`);
    };

    updateLayout();

    const innerSimulation = d3
      .forceSimulation(innerNodes)
      .force("center", d3.forceCenter(0, 0))
      .force("charge", d3.forceManyBody().strength(-18))
      .force("collision", d3.forceCollide(bubbleRadius + 4))
      .alpha(0.85)
      .alphaDecay(0.09)
      .on("tick", updateLayout);

    this.insetSimulation = innerSimulation;

    const insetDrag = d3
      .drag<SVGGElement, InsetNodeDatum>()
      .on("start", (event, datum) => {
        if (!event.active) {
          innerSimulation.alphaTarget(0.35).restart();
        }
        datum.fx = datum.x;
        datum.fy = datum.y;
      })
      .on("drag", (event, datum) => {
        datum.fx = event.x;
        datum.fy = event.y;
      })
      .on("end", (event, datum) => {
        if (!event.active) {
          innerSimulation.alphaTarget(0);
        }
        datum.fx = null;
        datum.fy = null;
      });

    nodeLayer
      .style("pointer-events", "all")
      .style("cursor", "grab")
      .call(insetDrag as never);

  }

  zoomIn(): void {
    if (!this.svg || !this.zoom) {
      return;
    }
    this.svg
      .transition()
      .duration(200)
      .call(this.zoom.scaleBy, 1.2, [this.dimensions.width / 2, this.dimensions.height / 2]);
  }

  zoomOut(): void {
    if (!this.svg || !this.zoom) {
      return;
    }
    this.svg
      .transition()
      .duration(200)
      .call(this.zoom.scaleBy, 0.8, [this.dimensions.width / 2, this.dimensions.height / 2]);
  }

  resetZoom(): void {
    if (!this.svg || !this.zoom) {
      return;
    }
    this.svg.transition().duration(220).call(this.zoom.transform, d3.zoomIdentity);
  }
}
