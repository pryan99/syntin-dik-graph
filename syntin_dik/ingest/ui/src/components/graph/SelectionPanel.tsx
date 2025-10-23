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
    <div className="selection-stack">
      <div>
        <h3>{node.label || node.id}</h3>
        <div className="meta-grid">
          <span className="meta-item">
            <strong>Tenants:</strong> {assetSummary?.tenants?.join(", ") || node.tenants?.join(", ") || "—"}
          </span>
          <span className="meta-item">
            <strong>DIKs:</strong> {assetSummary?.dik_count ?? node.dik_count ?? "—"}
          </span>
          <span className="meta-item">
            <strong>Behaviors:</strong> {node.behavior_count ?? "—"}
          </span>
        </div>
      </div>
      <section className="selection-section">
        <h4>Recent Behaviors</h4>
        {renderBehaviorSamples(node.behavior_count, node.behaviors)}
      </section>
      <section className="selection-section">
        <h4>DIK Samples</h4>
        {assetSummary?.sources?.length ? (
          <ul className="behavior-list">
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
  <div className="selection-stack">
    <div>
      <h3>{node.label || node.id}</h3>
      <div className="meta-grid">
        <span className="meta-item">
          <strong>Tenant:</strong> {node.tenant_id || "—"}
        </span>
        <span className="meta-item">
          <strong>Entity Types:</strong> {node.entity_types?.join(", ") || node.entity_type || "—"}
        </span>
        <span className="meta-item">
          <strong>Assets:</strong> {node.asset_ids?.length ? node.asset_ids.join(", ") : "—"}
        </span>
        <span className="meta-item">
          <strong>Behaviors:</strong> {node.behavior_count ?? "—"}
        </span>
      </div>
    </div>
    <section className="selection-section">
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
    <section className="selection-section">
      <h4>Behavior Samples</h4>
      {renderBehaviorSamples(node.behavior_count, node.behaviors)}
    </section>
  </div>
);

const BehaviorPanel = ({ node }: { node: FilteredGraph["nodes"][number] }) => {
  const tenants = node.tenants && node.tenants.length ? node.tenants.join(", ") : node.tenant_id || "—";
  const behaviorTypes = node.behavior_types && node.behavior_types.length ? node.behavior_types.join(", ") : "—";
  const recipes = node.recipes && node.recipes.length ? node.recipes.join(", ") : "—";
  const recordIds = Array.isArray(node.record_ids) ? node.record_ids : [];
  const dikEntries = Array.isArray(node.dik_entries) ? node.dik_entries.slice(0, 6) : [];
  const attributeEntries = Object.entries((node.attribute_values as Record<string, string[]> | undefined) || {});

  return (
    <div className="selection-stack">
      <div>
        <h3>{node.label || node.id}</h3>
        <div className="meta-grid">
          <span className="meta-item">
            <strong>Tenant:</strong> {tenants}
          </span>
          <span className="meta-item">
            <strong>Event Types:</strong> {behaviorTypes}
          </span>
          <span className="meta-item">
            <strong>Recipes:</strong> {recipes}
          </span>
          <span className="meta-item">
            <strong>Events:</strong> {node.behavior_count ?? "—"}
          </span>
        </div>
      </div>
      <section className="selection-section">
        <h4>Behavior Samples</h4>
        {renderBehaviorSamples(node.behavior_count, node.behaviors)}
      </section>
      <section className="selection-section">
        <h4>Attributes</h4>
        {attributeEntries.length ? (
          <ul className="behavior-list">
            {attributeEntries.map(([field, values]) => (
              <li key={field}>
                <strong>{field}:</strong> {values.join(", ")}
              </li>
            ))}
          </ul>
        ) : (
          <p>No attribute values captured.</p>
        )}
      </section>
      <section className="selection-section">
        <h4>Matched DIKs</h4>
        {dikEntries.length ? (
          <ul className="behavior-list">
            {dikEntries.map((entry, idx) => (
              <li key={`${entry.recipe}-${idx}`}>
                <code>{entry.value}</code> — {entry.recipe}
              </li>
            ))}
          </ul>
        ) : (
          <p>No DIK matches recorded yet.</p>
        )}
      </section>
      {recordIds.length ? (
        <section className="selection-section">
          <h4>Source Records</h4>
          <ul>
            {recordIds.slice(0, 6).map((recordId) => (
              <li key={recordId}>{recordId}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
};

export const SelectionPanel = ({ selectedNodeId, graph, summary }: SelectionPanelProps) => {
  if (!selectedNodeId) {
    return (
      <aside className="selection-panel card card--muted">
        <p>Select a node to explore details.</p>
      </aside>
    );
  }

  const node = graph.nodes.find((entry) => entry.id === selectedNodeId);
  if (!node) {
    return (
      <aside className="selection-panel card card--muted">
        <p>No details available for the selected node.</p>
      </aside>
    );
  }

  return (
    <aside className="selection-panel card card--elevated">
      {node.type === "asset" ? (
        <AssetPanel node={node} summary={summary} />
      ) : node.type === "behavior" ? (
        <BehaviorPanel node={node} />
      ) : (
        <PersonPanel node={node} />
      )}
    </aside>
  );
};
