import type { FilteredGraph } from "@state/GraphDataState";
import type { SummaryResponse } from "@types/api";

type SelectionPanelProps = {
  selectedNodeId: string | null;
  graph: FilteredGraph;
  summary: SummaryResponse | null;
};

const renderBehaviorSamples = (behaviorCount?: number, behaviors?: unknown[]) => {
  if (!behaviorCount && !behaviors?.length) {
    return <p>No behaviors recorded.</p>;
  }
  const items = (behaviors || []).slice(0, 5) as Array<{ type?: string; detail?: string; timestamp?: number }>;
  return (
    <ul className="behavior-list">
      {items.map((behavior, idx) => (
        <li key={`${behavior.type}-${idx}`}>
          <span className="behavior-type">{behavior.type || "event"}</span>
          <span className="behavior-detail">{behavior.detail || "—"}</span>
          {behavior.timestamp ? (
            <span className="behavior-time">
              {new Date(behavior.timestamp * 1000).toISOString().slice(0, 19)}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
};

const AssetPanel = ({
  node,
  summary,
}: {
  node: FilteredGraph["nodes"][number];
  summary: SummaryResponse | null;
}) => {
  const assetSummary = summary?.graph?.assets?.find((asset) => asset.link_target === node.id);
  return (
    <div>
      <h3>{node.label || node.id}</h3>
      <div className="asset-summary-grid">
        <span>
          <strong>Tenants:</strong> {assetSummary?.tenants?.join(", ") || node.tenants?.join(", ") || "—"}
        </span>
        <span>
          <strong>DIK Count:</strong> {assetSummary?.dik_count ?? node.dik_count ?? "—"}
        </span>
        <span>
          <strong>Behaviors:</strong> {node.behavior_count ?? "—"}
        </span>
      </div>
      <section>
        <h4>Recent Behaviors</h4>
        {renderBehaviorSamples(node.behavior_count, node.behaviors)}
      </section>
      <section>
        <h4>DIK Samples</h4>
        {assetSummary?.sources?.length ? (
          <ul>
            {assetSummary.sources.slice(0, 5).map((source, idx) => (
              <li key={`${source.dik}-${idx}`}>
                <code>{source.dik}</code> — {source.tenant_id} ({source.recipe})
              </li>
            ))}
          </ul>
        ) : (
          <p>No DIK sources captured yet.</p>
        )}
      </section>
    </div>
  );
};

const PersonPanel = ({ node }: { node: FilteredGraph["nodes"][number] }) => (
  <div>
    <h3>{node.label || node.id}</h3>
    <div className="asset-summary-grid">
      <span>
        <strong>Tenant:</strong> {node.tenant_id || "—"}
      </span>
      <span>
        <strong>Entity Types:</strong> {node.entity_types?.join(", ") || node.entity_type || "—"}
      </span>
      <span>
        <strong>Assets:</strong> {node.asset_ids?.length ? node.asset_ids.join(", ") : "—"}
      </span>
      <span>
        <strong>Behaviors:</strong> {node.behavior_count ?? "—"}
      </span>
    </div>
    <section>
      <h4>Recipes</h4>
      {node.recipes?.length ? (
        <ul>
          {node.recipes.map((recipe) => (
            <li key={recipe}>{recipe}</li>
          ))}
        </ul>
      ) : (
        <p>No recipes associated.</p>
      )}
    </section>
    <section>
      <h4>Behavior Samples</h4>
      {renderBehaviorSamples(node.behavior_count, node.behaviors)}
    </section>
  </div>
);

export const SelectionPanel = ({ selectedNodeId, graph, summary }: SelectionPanelProps) => {
  if (!selectedNodeId) {
    return (
      <aside className="selection-panel hidden">
        <div className="placeholder">
          <p>Select a node to explore details.</p>
        </div>
      </aside>
    );
  }

  const node = graph.nodes.find((entry) => entry.id === selectedNodeId);
  if (!node) {
    return (
      <aside className="selection-panel hidden">
        <div className="placeholder">
          <p>No details available for the selected node.</p>
        </div>
      </aside>
    );
  }

  return (
    <aside className="selection-panel">
      {node.type === "asset" ? <AssetPanel node={node} summary={summary} /> : <PersonPanel node={node} />}
    </aside>
  );
};
