import * as d3 from "d3";
import type { NetworkGraph, NetworkLink, NetworkNode } from "@types/api";
import type { GraphRenderer, GraphRendererOptions } from "../GraphRenderer";
import { toRecipeKey } from "@utils/format";
import { colorForRecipe } from "@graph/colors";

const ASSET_COLOR = "#0d9488";
const PERSON_COLOR = "#2563eb";
const LINK_COLOR = "#6366f1";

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

const linkStroke = (link: NetworkLink) => {
  const recipe = toRecipeKey((link.metadata?.recipe as string | undefined) ?? null);
  if (recipe) {
    return "#f59e0b";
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
  private simulationNodes: (NetworkNode & d3.SimulationNodeDatum)[] | null = null;
  private dikOverlay:
    | {
        group: d3.Selection<SVGGElement, unknown, null, undefined>;
        petals: d3.Selection<SVGGElement, { angle: number; entry: { recipe: string; value: string } }, SVGGElement, unknown>;
        radius: number;
        nodeId: string;
      }
    | null = null;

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
    this.svg.call(this.zoom as never);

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
      this.renderDikOverlay(null);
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
  }

  private renderGraph(graph: NetworkGraph): void {
    if (!this.container) {
      return;
    }
    this.graph = graph;

    this.container.selectAll("*").remove();
    this.renderDikOverlay(null);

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
      .attr("r", (d) => (d.type === "asset" ? 24 : 20))
      .attr("fill", (d) => nodeColor(d))
      .attr("stroke", "#0f172a")
      .attr("stroke-width", 1.5);

    this.nodeSelection
      .append("text")
      .attr("class", "graph-node-label")
      .attr("text-anchor", "middle")
      .attr("dy", (d) => (d.type === "asset" ? 28 : 24))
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

      this.positionDikOverlay();
    });
  }

  private renderDikOverlay(nodeId: string | null): void {
    if (!this.container) {
      return;
    }

    if (this.dikOverlay) {
      this.dikOverlay.group.remove();
      this.dikOverlay = null;
    }

    if (!nodeId || !this.graph) {
      return;
    }

    const node = this.graph.nodes.find((entry) => entry.id === nodeId) as
      | (NetworkNode & { dik_entries?: { recipe: string; value: string }[] })
      | undefined;

    if (!node || !Array.isArray(node.dik_entries) || !node.dik_entries.length) {
      return;
    }

    const entries = node.dik_entries.slice(0, 10);
    const radius = 52;
    const angleStep = (Math.PI * 2) / entries.length;
    const overlayData = entries.map((entry, index) => ({
      entry,
      angle: angleStep * index,
    }));

    const overlayGroup = this.container.append("g").attr("class", "dik-overlay");
    const petals = overlayGroup
      .selectAll<SVGGElement, typeof overlayData[number]>("g.dik-petal")
      .data(overlayData)
      .enter()
      .append("g")
      .attr("class", "dik-petal");

    petals
      .append("circle")
      .attr("class", "dik-petal-circle")
      .attr("r", 18)
      .attr("fill", (d) => colorForRecipe(d.entry.recipe));

    const label = petals
      .append("text")
      .attr("class", "dik-petal-text")
      .attr("text-anchor", "middle");

    label
      .append("tspan")
      .attr("x", 0)
      .attr("dy", "-0.1em")
      .text((d) => recipeAbbreviation(d.entry.recipe || ""));

    label
      .append("tspan")
      .attr("x", 0)
      .attr("dy", "1.1em")
      .text((d) => dikPreview(d.entry.value || ""));

    petals.append("title").text(
      (d) => `${d.entry.recipe}: ${d.entry.value}`,
    );

    const remaining = (node.dik_count ?? entries.length) - entries.length;
    if (remaining > 0) {
      overlayGroup
        .append("text")
        .attr("class", "dik-petal-more")
        .attr("text-anchor", "middle")
        .attr("y", radius + 22)
        .text(`+${remaining} more`);
    }

    this.dikOverlay = {
      group: overlayGroup,
      petals,
      radius,
      nodeId,
    };

    this.positionDikOverlay();
  }

  private positionDikOverlay(): void {
    if (!this.dikOverlay || !this.simulationNodes) {
      return;
    }

    const hostNode = this.simulationNodes.find((entry) => entry.id === this.dikOverlay?.nodeId);
    if (!hostNode || hostNode.x === undefined || hostNode.y === undefined) {
      return;
    }

    const originX = hostNode.x ?? 0;
    const originY = hostNode.y ?? 0;

    this.dikOverlay.group.attr("transform", `translate(${originX}, ${originY})`);

    this.dikOverlay.petals.attr("transform", (d) => {
      const x = Math.cos(d.angle) * this.dikOverlay!.radius;
      const y = Math.sin(d.angle) * this.dikOverlay!.radius;
      return `translate(${x}, ${y})`;
    });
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
