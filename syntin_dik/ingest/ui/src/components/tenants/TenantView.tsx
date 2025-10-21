import { useGraphData } from "@state/GraphDataState";
import { useAppState } from "@state/AppState";
import type { BehaviorEvent, TenantRecord, TenantSummary } from "@types/api";

const renderJsonCell = (value?: Record<string, unknown>) =>
  value && Object.keys(value).length ? <pre>{JSON.stringify(value, null, 2)}</pre> : "—";

const BehaviorList = ({ behaviors = [] }: { behaviors?: BehaviorEvent[] }) => {
  if (!behaviors.length) {
    return <span>—</span>;
  }
  return (
    <ul className="behavior-list">
      {behaviors.slice(0, 4).map((behavior, idx) => (
        <li key={`${behavior.type}-${idx}`}>
          <span className="behavior-type">{behavior.type}</span>{" "}
          <span className="behavior-detail">{behavior.detail || "—"}</span>{" "}
          {behavior.timestamp ? (
            <span className="behavior-time">{new Date(behavior.timestamp * 1000).toISOString().slice(0, 19)}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
};

type RecordTableProps = {
  tenant: TenantSummary;
  onExplore: (record: TenantRecord) => void;
};

const RecordTable = ({ tenant, onExplore }: RecordTableProps) => (
  <div className="table-wrapper card card--bordered">
    <table className="table">
      <thead>
        <tr>
          <th>Asset Label</th>
          <th>Link Target</th>
          <th>Recipes</th>
          <th>Entity Type</th>
          <th>Raw Payload</th>
          <th>Normalized Payload</th>
          <th>DIKs</th>
          <th>Behaviors</th>
          <th>Graph</th>
        </tr>
      </thead>
      <tbody>
        {(tenant.records || []).map((record, index) => (
          <tr key={record.record_id ?? `${tenant.tenant_id}-${index}`}>
            <td>{record.asset_label ?? "—"}</td>
            <td>
              {record.link_target ? <code>{record.link_target}</code> : "—"}
            </td>
            <td>{record.recipes?.length ? record.recipes.join(", ") : "—"}</td>
            <td>{record.entity_type || tenant.entity_type || "—"}</td>
            <td>{renderJsonCell(record.raw_payload)}</td>
            <td>{renderJsonCell(record.normalized_payload)}</td>
            <td>{renderJsonCell(record.dik_map)}</td>
            <td>
              <BehaviorList behaviors={record.behaviors} />
            </td>
            <td>
              <button type="button" className="btn btn--ghost btn--xs" onClick={() => onExplore(record)}>
                Explore
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const TenantCard = ({
  tenant,
  onExplore,
}: {
  tenant: TenantSummary;
  onExplore: (record: TenantRecord) => void;
}) => (
  <article className="tenant-card card card--elevated">
    <header>
      <h3>{tenant.tenant_id}</h3>
    </header>
    <div className="tenant-meta">
      <span>
        <strong>Entity:</strong> {tenant.entity_type || "—"}
      </span>
      <span>
        <strong>Records:</strong> {tenant.records.length}
      </span>
    </div>
    <RecordTable tenant={tenant} onExplore={onExplore} />
  </article>
);

export const TenantView = () => {
  const { summary, setSelectedAsset, setHighlightedNode } = useGraphData();
  const { setView } = useAppState();

  if (!summary || summary.tenants.length === 0) {
    return (
      <section className="view active">
        <div className="placeholder">
          <p>No ingestions yet. Populate the demo or post to <code>POST /ingest</code>.</p>
        </div>
      </section>
    );
  }

  const handleExplore = (record: TenantRecord) => {
    const assetId =
      record.link_target ||
      Object.values(record.edge_targets || {}).find(Boolean) ||
      null;
    if (assetId) {
      setSelectedAsset(assetId);
      setHighlightedNode(assetId);
      setView("graph");
    } else {
      setHighlightedNode(null);
      setView("graph");
    }
  };

  return (
    <section className="view active">
      <div className="tenant-grid">
        {summary.tenants.map((tenant) => (
          <TenantCard key={tenant.tenant_id} tenant={tenant} onExplore={handleExplore} />
        ))}
      </div>
    </section>
  );
};
