import { useCallback, useEffect, useMemo, useState } from "react";
import type { ChangeEvent } from "react";
import { GraphCanvas } from "@components/graph/GraphCanvas";
import type { FilteredGraph } from "@state/GraphDataState";
import { useGraphData } from "@state/GraphDataState";
import type { NetworkGraph, SummaryResponse, TenantRecord, NetworkNode } from "@types/api";

const emptyGraph: FilteredGraph = { nodes: [], links: [], filteredOut: false, assetIds: [] };

const collectAssetRecords = (assetId: string, records: TenantRecord[] | undefined) => {
  if (!assetId || !records?.length) {
    return [];
  }
  return records.filter((record) => {
    if (record.link_target === assetId) {
      return true;
    }
    return Object.values(record.edge_targets || {}).includes(assetId);
  });
};

const gatherAssetRecords = (assetId: string, summary: SummaryResponse | null) => {
  if (!assetId || !summary?.tenants?.length) {
    return [] as Array<{ tenantId: string; record: TenantRecord }>;
  }
  const results: Array<{ tenantId: string; record: TenantRecord }> = [];
  summary.tenants.forEach((tenant) => {
    const matches = collectAssetRecords(assetId, tenant.records);
    matches.forEach((record) => {
      results.push({ tenantId: tenant.tenant_id, record });
    });
  });
  return results;
};

const buildAssetGraph = (assetId: string, network: NetworkGraph | null): FilteredGraph => {
  if (!assetId || !network) {
    return emptyGraph;
  }
  const nodesById = new Map(network.nodes.map((node) => [node.id, node]));
  const links = [] as FilteredGraph["links"];
  const nodeIds = new Set<string>();

  (network.links || []).forEach((link) => {
    const sourceId = typeof link.source === "object" ? link.source.id : link.source;
    const targetId = typeof link.target === "object" ? link.target.id : link.target;
    if (!sourceId || !targetId) {
      return;
    }
    if (sourceId === assetId || targetId === assetId) {
      nodeIds.add(sourceId);
      nodeIds.add(targetId);
      links.push({
        ...link,
        source: sourceId,
        target: targetId,
      });
    }
  });

  const nodes = Array.from(nodeIds)
    .map((id) => nodesById.get(id))
    .filter(Boolean)
    .map((node) => ({ ...node })) as FilteredGraph["nodes"];

  return {
    nodes,
    links,
    filteredOut: false,
    assetIds: assetId ? [assetId] : [],
  };
};

export const AssetView = () => {
  const {
    summary,
    network,
    selectedAssetId,
    setSelectedAsset,
  } = useGraphData();

  const assets = summary?.graph?.assets || [];
  const sortedAssets = useMemo(
    () => assets.slice().sort((a, b) => a.link_target.localeCompare(b.link_target)),
    [assets],
  );

  const activeAssetId = selectedAssetId || sortedAssets[0]?.link_target || "";
  const [activeTenantTab, setActiveTenantTab] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedAssetId && sortedAssets.length) {
      setSelectedAsset(sortedAssets[0].link_target);
    }
  }, [selectedAssetId, setSelectedAsset, sortedAssets]);

  const assetSummary = sortedAssets.find((asset) => asset.link_target === activeAssetId);
  const assetRecords = useMemo(() => gatherAssetRecords(activeAssetId, summary?.tenants), [activeAssetId, summary]);

  const groupedByTenant = useMemo(() => {
    const grouped = new Map<string, TenantRecord[]>();
    assetRecords.forEach(({ tenantId, record }) => {
      const list = grouped.get(tenantId) || [];
      list.push(record);
      grouped.set(tenantId, list);
    });
    return grouped;
  }, [assetRecords]);

  const tenantTabs = useMemo(() => Array.from(groupedByTenant.keys()).sort(), [groupedByTenant]);

  const assetGraph = useMemo(() => buildAssetGraph(activeAssetId, network), [activeAssetId, network]);

  const noopHighlight = useCallback((_node: NetworkNode | null) => undefined, []);

  const selectedTab = activeTenantTab && tenantTabs.includes(activeTenantTab) ? activeTenantTab : tenantTabs[0] || null;

  const handleAssetChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value;
    setSelectedAsset(value || null);
    setActiveTenantTab(null);
  };

  return (
    <section className="view active">
      <div className="asset-controls">
        <label htmlFor="asset-select">Choose a linked asset:</label>
        <select id="asset-select" value={activeAssetId} onChange={handleAssetChange}>
          <option value="">Select an asset</option>
          {sortedAssets.map((asset) => (
            <option key={asset.link_target} value={asset.link_target}>
              {asset.link_target}
            </option>
          ))}
        </select>
      </div>
      {activeAssetId ? (
        <>
          <div className="asset-summary card card--elevated">
            <h3>{assetSummary?.link_target ?? activeAssetId}</h3>
            <div className="meta-grid">
              <span className="meta-item">
                <strong>Tenants:</strong> {assetSummary?.tenants?.join(", ") || "—"}
              </span>
              <span className="meta-item">
                <strong>DIKs:</strong> {assetSummary?.dik_count ?? "—"}
              </span>
              <span className="meta-item">
                <strong>Sources:</strong> {assetRecords.length}
              </span>
            </div>
          </div>
          <div className="asset-tabs">
            <div className="asset-tab-buttons">
              {tenantTabs.map((tenantId) => (
                <button
                  key={tenantId}
                  type="button"
                  className={`asset-tab-button ${tenantId === selectedTab ? "active" : ""}`}
                  onClick={() => setActiveTenantTab(tenantId)}
                >
                  {tenantId}
                </button>
              ))}
            </div>
            <div className="asset-tab-content card card--bordered">
              {tenantTabs.map((tenantId) => (
                <div
                  key={tenantId}
                  className={`asset-tab-panel ${tenantId === selectedTab ? "active" : ""}`}
                  data-tenant={tenantId}
                >
                  {(groupedByTenant.get(tenantId) || []).map((record, idx) => (
                    <article className="asset-card card card--bordered" key={`${tenantId}-${idx}`}>
                      <header>
                        <h4>{record.asset_label || record.record_id || `Record ${idx + 1}`}</h4>
                        <span>{record.recipes?.join(", ") || "—"}</span>
                      </header>
                      <div className="meta-grid">
                        <span className="meta-item">
                          <strong>Entity:</strong> {record.entity_type || "—"}
                        </span>
                        <span className="meta-item">
                          <strong>Link Target:</strong> {record.link_target || "—"}
                        </span>
                        <span className="meta-item">
                          <strong>Behaviors:</strong> {(record.behaviors || []).length}
                        </span>
                      </div>
                      <pre>{JSON.stringify(record.normalized_payload || {}, null, 2)}</pre>
                    </article>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="asset-canvas card card--elevated">
            {assetGraph.links.length ? (
              <GraphCanvas
                graph={assetGraph}
                highlightedNodeId={null}
                onHighlight={noopHighlight}
              />
            ) : (
              <div className="placeholder">
                <p>No connections for this asset.</p>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="card card--muted">
          <p>Select an asset to explore its linked tenants and identifiers.</p>
        </div>
      )}
    </section>
  );
};
