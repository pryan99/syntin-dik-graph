const tenantsView = document.getElementById("tenants-view");
const graphCanvas = document.getElementById("graph-canvas");
const graphSelection = document.getElementById("graph-selection");
const graphPlaceholder = document.getElementById("graph-placeholder");
const graphView = document.getElementById("graph-view");
const auditView = document.getElementById("audit-view");
const statusBanner = document.getElementById("status-banner");
const legendRecipes = document.getElementById("legend-recipes");
const recipeFilters = document.getElementById("recipe-filters");
const tenantFilters = document.getElementById("tenant-filters");
const assetToggle = document.getElementById("toggle-assets");
const assetSelect = document.getElementById("asset-select");
const assetInfo = document.getElementById("asset-summary");
const assetTabs = document.getElementById("asset-tabs");
const assetTabButtons = document.getElementById("asset-tab-buttons");
const assetTabContent = document.getElementById("asset-tab-content");
const assetCanvas = document.getElementById("asset-canvas");

const populateButton = document.getElementById("populate-demo");
const resetButton = document.getElementById("reset-state");
const refreshButton = document.getElementById("refresh-summary");
const tabButtons = document.querySelectorAll(".view-tabs button");

const d3Instance = window.d3;

const recipeColors = {
  email: "#2563eb",
  phone: "#0f766e",
  name: "#7c3aed",
  "name-email": "#22d3ee",
  "email-phone": "#f59e0b",
  "name-phone": "#ec4899",
  "name-email-phone": "#84cc16",
};

let summary = null;
let network = { nodes: [], links: [] };
let availableRecipes = new Set();
let activeRecipes = new Set();
let availableTenants = new Set();
let activeTenants = new Set();
let showAssetNodes = true;
let highlightedNodeId = null;
let zoomHandler = null;
let svgRoot = null;
let zoomContainer = null;
let currentDimensions = { width: 900, height: 600 };
let selectedAssetId = "";
let latestGraphSummary = null;
let latestNetworkData = null;
let latestFilteredGraph = null;
let currentNodeSelection = null;
let currentLinkSelection = null;
let currentGraphData = { nodes: [], links: [] };
let selectedPersonNodeData = null;
let selectedAssetNodeData = null;

function setStatus(message, type = "info") {
  if (!message) {
    statusBanner.classList.add("hidden");
    return;
  }

  statusBanner.textContent = message;
  statusBanner.classList.remove("hidden", "info", "success", "error");
  statusBanner.classList.add(type);
}

function setActiveView(name) {
  tabButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.view === name);
  });

  document.querySelectorAll(".view").forEach((section) => {
    section.classList.toggle("active", section.id === `${name}-view`);
  });

  if (name === "asset" && selectedAssetId) {
    renderAssetSubgraph(selectedAssetId);
  }
}

function zoomBy(factor) {
  if (!svgRoot || !zoomHandler) {
    return;
  }
  const { width, height } = currentDimensions;
  svgRoot
    .transition()
    .duration(200)
    .call(zoomHandler.scaleBy, factor, [width / 2, height / 2]);
}

function resetZoom() {
  if (!svgRoot || !zoomHandler) {
    return;
  }
  svgRoot.transition().duration(250).call(zoomHandler.transform, d3Instance.zoomIdentity);
}

async function fetchSummary() {
  const response = await fetch("/report/summary");
  if (!response.ok) {
    throw new Error(`Failed to fetch summary: ${response.status}`);
  }
  return response.json();
}

async function fetchNetwork() {
  const response = await fetch("/graph/network");
  if (!response.ok) {
    throw new Error(`Failed to fetch network: ${response.status}`);
  }
  return response.json();
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Request failed (${response.status}): ${detail}`);
  }
  return response.json();
}

function jsonBlock(data) {
  return `<pre>${JSON.stringify(data, null, 2)}</pre>`;
}

function headerMeta(label, value) {
  return `<span><strong>${label}:</strong> ${value}</span>`;
}

function toRecipeKey(recipe) {
  return (recipe || "").toLowerCase();
}

function formatRecipeLabel(recipe) {
  return recipe
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" + ");
}

function colorForRecipe(recipe) {
  const key = toRecipeKey(recipe);
  if (!key) {
    return "#94a3b8";
  }
  return recipeColors[key] || "#94a3b8";
}

function recipesFromMetadata(metadata) {
  if (!metadata) {
    return [];
  }
  const values = [];
  const primary = toRecipeKey(metadata.recipe);
  if (primary) {
    values.push(primary);
  }
  if (Array.isArray(metadata.recipes)) {
    metadata.recipes
      .map((name) => toRecipeKey(name))
      .filter((value) => Boolean(value) && !values.includes(value))
      .forEach((value) => values.push(value));
  }
  return values;
}

function primaryRecipe(metadata) {
  const values = recipesFromMetadata(metadata);
  return values.length ? values[0] : null;
}

function renderTenants(tenants = []) {
  if (!tenants.length) {
    tenantsView.innerHTML = `
      <div class="placeholder">
        <p>No ingestions yet. Populate the demo or submit payloads to <code>POST /ingest</code>.</p>
      </div>
    `;
    return;
  }

  const fragments = tenants.map((tenant) => {
    const records = tenant.records
      .map((record) => {
        const entityType = record.entity_type || tenant.entity_type || "—";
        return `
          <tr>
            <td>${record.asset_label ?? "—"}</td>
            <td><code>${record.link_target ?? "—"}</code></td>
            <td>${Array.isArray(record.recipes) ? record.recipes.join(", ") : "—"}</td>
            <td>${entityType}</td>
            <td>${jsonBlock(record.raw_payload || {})}</td>
            <td>${jsonBlock(record.normalized_payload || {})}</td>
            <td>${jsonBlock(record.dik_map || {})}</td>
            <td>${renderBehaviors(record.behaviors || [])}</td>
            <td>
              <button type="button" class="person-graph" data-tenant="${tenant.tenant_id}" data-link="${record.link_target || ""}">
                Explore
              </button>
            </td>
          </tr>
        `;
      })
      .join("");

    return `
      <article class="tenant-card">
        <h3>${tenant.tenant_id}</h3>
        <div class="tenant-meta">
          ${headerMeta("Entity", tenant.entity_type)}
          ${headerMeta("Records", tenant.records.length)}
        </div>
        <div class="table-wrapper">
          <table>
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
            <tbody>${records}</tbody>
          </table>
        </div>
        <div class="tenant-person-graph" id="tenant-graph-${tenant.tenant_id}">
          <div class="placeholder">Select a record above to visualize the person graph.</div>
        </div>
      </article>
    `;
  });

  tenantsView.innerHTML = fragments.join("");
  attachTenantGraphHandlers();
}

function renderBehaviors(behaviors = []) {
  if (!behaviors.length) {
    return "—";
  }
  const items = behaviors
    .slice(0, 4)
    .map(
      (event) =>
        `<li><span class="behavior-type">${event.type}</span> <span class="behavior-detail">${event.detail}</span> <span class="behavior-time">${new Date(
          event.timestamp * 1000,
        ).toISOString().slice(0, 19)}</span></li>`
    )
    .join("");
  return `<ul class="behavior-list">${items}</ul>`;
}

function attachTenantGraphHandlers() {
  const buttons = tenantsView.querySelectorAll(".person-graph");
  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      const tenantId = button.dataset.tenant;
      const linkTarget = button.dataset.link;
      renderTenantPersonGraph(tenantId, linkTarget);
    });
  });
}

function updateSelectionPanel(assets = []) {
  if (!graphSelection) {
    return;
  }

  if (selectedPersonNodeData) {
    const content = buildPersonDetailPanel(selectedPersonNodeData);
    if (content) {
      graphSelection.classList.remove("hidden");
      graphSelection.innerHTML = content;
      return;
    }
  }

  if (selectedAssetNodeData) {
    const assetSummary = Array.isArray(assets)
      ? assets.find((asset) => asset.link_target === selectedAssetNodeData.id)
      : null;
    const content = buildAssetDetailPanel(selectedAssetNodeData, assetSummary);
    if (content) {
      graphSelection.classList.remove("hidden");
      graphSelection.innerHTML = content;
      return;
    }
  }

  graphSelection.classList.add("hidden");
  graphSelection.innerHTML = "";
}

function buildPersonDetailPanel(personNode = null) {
  if (!summary || !personNode || !personNode.tenant_id) {
    return "";
  }

  const assetIds = Array.isArray(personNode.asset_ids)
    ? personNode.asset_ids.filter((value) => Boolean(value))
    : personNode.asset_ids
      ? [personNode.asset_ids]
      : [];

  if (!assetIds.length) {
    return "";
  }

  const recordsById = new Map();
  assetIds.forEach((assetId) => {
    collectTenantRecords(personNode.tenant_id, assetId).forEach((entry) => {
      const recordId = entry.record.record_id || `${personNode.tenant_id}::${assetId}::${entry.index}`;
      if (!recordsById.has(recordId)) {
        recordsById.set(recordId, { ...entry, assetId });
      }
    });
  });

  const entries = Array.from(recordsById.values());
  if (!entries.length) {
    return "";
  }

  const aggregatedBehaviors = Array.isArray(personNode.behaviors) ? personNode.behaviors : [];
  const behaviorSummary = aggregatedBehaviors.length
    ? `
      <section class="person-aggregate-behaviors">
        <h5>Recent Behaviors</h5>
        <ul>
          ${aggregatedBehaviors
            .slice(0, 5)
            .map((behavior) => {
              if (!behavior) {
                return "";
              }
              const type = behavior.type || "event";
              const detail = behavior.detail ? ` — ${behavior.detail}` : "";
              let timestamp = "";
              if (behavior.timestamp) {
                const date = new Date(Number(behavior.timestamp) * 1000);
                if (!Number.isNaN(date.valueOf())) {
                  timestamp = ` @ ${date.toISOString().slice(0, 16)}`;
                }
              }
              return `<li>${type}${detail}${timestamp}</li>`;
            })
            .join("")}
        </ul>
      </section>
    `
    : "";

  const dikSets = entries.map(({ record }) => new Set(Object.values(record.dik_map || {}).map((value) => String(value))));
  let sharedDiks = new Set();
  if (dikSets.length > 1) {
    sharedDiks = new Set(dikSets[0]);
    for (let idx = 1; idx < dikSets.length; idx += 1) {
      const current = dikSets[idx];
      sharedDiks = new Set(Array.from(sharedDiks).filter((value) => current.has(value)));
      if (!sharedDiks.size) {
        break;
      }
    }
  }

  const sharedNote = sharedDiks.size
    ? '<p class="person-detail-note">Shared DIKs across events are highlighted.</p>'
    : "";

  const recordSections = entries
    .map(({ record, index, entityType, assetId }) => {
      const recipes = Array.isArray(record.recipes) && record.recipes.length ? record.recipes.join(", ") : "—";
      const dikEntries = Object.entries(record.dik_map || {});
      const dikHtml = dikEntries.length
        ? dikEntries
            .map(([recipe, dikValue]) => {
              if (!dikValue) {
                return `<span class="dik-chip">${recipe}: —</span>`;
              }
              const valueStr = String(dikValue);
              const shared = sharedDiks.has(valueStr);
              const shortValue = valueStr.length > 16 ? `${valueStr.slice(0, 8)}…${valueStr.slice(-4)}` : valueStr;
              const chipClass = shared ? "dik-chip shared" : "dik-chip";
              return `<span class="${chipClass}" title="${valueStr}">${recipe}</span><code class="dik-hash">${shortValue}</code>`;
            })
            .join("")
        : "<span class=\"dik-empty\">No DIKs generated.</span>";

      const behaviorHtml = renderBehaviors(record.behaviors || []);
      const payloadHtml = jsonBlock(record.raw_payload || {});
      const recordTitle = record.record_id ? record.record_id : `Record ${index + 1}`;
      const assetLabel = record.asset_label || assetId;

      return `
        <article class="person-record">
          <header>
            <h4>${recordTitle}</h4>
            <div class="person-record-meta">
              <span><strong>Asset:</strong> <code>${assetLabel}</code></span>
              <span><strong>Recipes:</strong> ${recipes}</span>
              <span><strong>Behaviors:</strong> ${Array.isArray(record.behaviors) ? record.behaviors.length : 0}</span>
            </div>
          </header>
          <section class="person-record-diks">
            <h5>DIKs</h5>
            <div class="dik-collection">${dikHtml}</div>
          </section>
          <section class="person-record-behaviors">
            <h5>Behaviors</h5>
            ${behaviorHtml}
          </section>
          <section class="person-record-payload">
            <h5>Raw Payload</h5>
            ${payloadHtml}
          </section>
        </article>
      `;
    })
    .join("");

  const headerLabel = personNode.label || "Person";
  const entityTypesLabel = Array.isArray(personNode.entity_types) && personNode.entity_types.length
    ? personNode.entity_types.join(", ")
    : personNode.entity_type || "—";
  const recipesSummary = Array.isArray(personNode.recipes) && personNode.recipes.length
    ? personNode.recipes.join(", ")
    : "—";

  return `
    <section class="person-detail">
      <header>
        <h3>${headerLabel}</h3>
        <div class="person-detail-meta">
          <span><strong>Tenant:</strong> ${personNode.tenant_id}</span>
          <span><strong>Entity Type:</strong> ${entityTypesLabel}</span>
          <span><strong>Records:</strong> ${personNode.record_count || entries.length}</span>
          <span><strong>Behaviors:</strong> ${personNode.behavior_count || 0}</span>
          <span><strong>Recipes:</strong> ${recipesSummary}</span>
        </div>
        ${sharedNote}
      </header>
      ${behaviorSummary}
      <div class="person-records">${recordSections}</div>
    </section>
  `;
}

function buildAssetDetailPanel(assetNode, assetSummary) {
  if (!assetNode) {
    return "";
  }

  const label = assetNode.label || assetNode.id.split("::").slice(-1)[0] || assetNode.id;
  const tenants = Array.isArray(assetSummary?.tenants) ? assetSummary.tenants : [];
  const sources = Array.isArray(assetSummary?.sources) ? assetSummary.sources : [];
  const recipes = new Set();
  sources.forEach((source) => {
    if (source.recipe) {
      recipes.add(source.recipe);
    }
  });
  const samples = sources
    .slice(0, 6)
    .map((source) => {
      const dik = source.dik ? source.dik.toString() : "";
      const short = dik.length > 16 ? `${dik.slice(0, 8)}…${dik.slice(-4)}` : dik;
      return `<li><code>${short}</code> <span class="sample-meta">(${source.tenant_id || "?"})</span></li>`;
    })
    .join("");

  const behaviorList = Array.isArray(assetNode.behaviors)
    ? assetNode.behaviors
        .slice(0, 6)
        .map((behavior) => {
          if (!behavior) {
            return "";
          }
          const type = behavior.type || "event";
          const detail = behavior.detail ? ` — ${behavior.detail}` : "";
          let timestamp = "";
          if (behavior.timestamp) {
            const date = new Date(Number(behavior.timestamp) * 1000);
            if (!Number.isNaN(date.valueOf())) {
              timestamp = ` @ ${date.toISOString().slice(0, 16)}`;
            }
          }
          return `<li>${type}${detail}${timestamp}</li>`;
        })
        .join("")
    : "";

  const recipeLabel = recipes.size ? Array.from(recipes).join(", ") : "—";
  const tenantLabel = tenants.length ? tenants.join(", ") : "—";
  const dikCount = assetSummary?.dik_count ?? assetNode.dik_count ?? 0;

  return `
    <section class="asset-detail">
      <header>
        <h3>${label}</h3>
        <div class="asset-detail-meta">
          <span><strong>Asset ID:</strong> <code>${assetNode.id}</code></span>
          <span><strong>Tenants:</strong> ${tenantLabel}</span>
          <span><strong>Recipes:</strong> ${recipeLabel}</span>
          <span><strong>DIKs:</strong> ${dikCount}</span>
          <span><strong>Behaviors:</strong> ${assetNode.behavior_count || 0}</span>
        </div>
      </header>
      <section class="asset-detail-behaviors">
        <h5>Recent Behaviors</h5>
        ${behaviorList ? `<ul>${behaviorList}</ul>` : "<p>No behaviors recorded.</p>"}
      </section>
      <section class="asset-detail-sources">
        <h5>Sample DIKs</h5>
        ${samples ? `<ul class="asset-sample-list">${samples}</ul>` : "<p>No DIK sources captured yet.</p>"}
      </section>
    </section>
  `;
}

function collectAvailableRecipes(networkData) {
  const recipes = new Set();
  (networkData.links || []).forEach((link) => {
    const metadata = link.metadata || {};
    const single = toRecipeKey(metadata.recipe);
    if (single) {
      recipes.add(single);
    }
    if (Array.isArray(metadata.recipes)) {
      metadata.recipes
        .map((name) => toRecipeKey(name))
        .filter((value) => Boolean(value))
        .forEach((value) => recipes.add(value));
    }
  });
  return recipes;
}

function collectAvailableTenants(summaryData) {
  const tenants = new Set();
  (summaryData.tenants || []).forEach((tenant) => {
    if (tenant.tenant_id) {
      tenants.add(tenant.tenant_id);
    }
  });
  if (!tenants.size && summaryData.graph) {
    (summaryData.graph.assets || []).forEach((asset) => {
      (asset.tenants || []).forEach((tenant) => tenants.add(tenant));
    });
  }
  return tenants;
}

function collectAssetRecords(assetId) {
  const results = [];
  if (!summary || !assetId) {
    return results;
  }
  (summary.tenants || []).forEach((tenant) => {
    (tenant.records || []).forEach((record, index) => {
      const targets = new Set();
      if (record.link_target) {
        targets.add(record.link_target);
      }
      Object.values(record.edge_targets || {}).forEach((target) => {
        if (target) {
          targets.add(target);
        }
      });
      if (targets.has(assetId)) {
        results.push({ tenantId: tenant.tenant_id, record, index });
      }
    });
  });
  return results;
}

function collectTenantRecords(tenantId, linkTarget) {
  if (!summary) {
    return [];
  }
  const tenant = (summary.tenants || []).find((entry) => entry.tenant_id === tenantId);
  if (!tenant) {
    return [];
  }
  return (tenant.records || [])
    .map((record, index) => ({ record, index, entityType: tenant.entity_type }))
    .filter(({ record }) => {
      if (record.link_target === linkTarget) {
        return true;
      }
      const targets = Object.values(record.edge_targets || {});
      return targets.includes(linkTarget);
    });
}

function populateAssetSelect(networkData) {
  if (!assetSelect) {
    return;
  }
  const assetNodes = (networkData.nodes || []).filter((node) => node.type === "asset");
  const existing = new Set(assetNodes.map((node) => node.id));
  if (!existing.has(selectedAssetId)) {
    selectedAssetId = "";
  }

  assetSelect.innerHTML = '<option value="">Select an asset</option>';
  assetNodes
    .sort((a, b) => a.label.localeCompare(b.label))
    .slice(0, 500)
    .forEach((node) => {
      const option = document.createElement("option");
      option.value = node.id;
      option.textContent = node.label || node.id;
      assetSelect.appendChild(option);
    });

  assetSelect.value = selectedAssetId;
  if (selectedAssetId) {
    renderAssetSubgraph(selectedAssetId);
  } else {
    assetInfo.classList.add("placeholder");
    assetInfo.innerHTML = "<p>Select an asset to explore its linked tenants and identifiers.</p>";
    assetTabs.classList.add("hidden");
    assetTabButtons.innerHTML = "";
    assetTabContent.innerHTML = "";
    assetCanvas.innerHTML = "<div class=\"placeholder\"><p>No asset selected.</p></div>";
  }
}

function renderAssetSummaryPanel(assetId, records) {
  if (!assetId || !records.length) {
    assetInfo.classList.add("placeholder");
    assetInfo.innerHTML = "<p>Select an asset to explore its linked tenants and identifiers.</p>";
    return;
  }

  const tenants = new Set();
  const recipes = new Set();
  const entityTypes = new Set();
  let dikCount = 0;
  records.forEach(({ tenantId, record }) => {
    tenants.add(tenantId);
    (record.recipes || []).forEach((recipe) => recipes.add(recipe));
    if (record.entity_type) {
      entityTypes.add(record.entity_type);
    }
    dikCount += Object.keys(record.dik_map || {}).length;
  });

  assetInfo.classList.remove("placeholder");
  assetInfo.innerHTML = `
    <h3>${nodeLabel(assetId)}</h3>
    <div class="asset-summary-grid">
      <div><strong>Tenants:</strong> ${tenants.size ? Array.from(tenants).join(", ") : "—"}</div>
      <div><strong>Entity Types:</strong> ${entityTypes.size ? Array.from(entityTypes).join(", ") : "—"}</div>
      <div><strong>Recipes:</strong> ${recipes.size ? Array.from(recipes).join(", ") : "—"}</div>
      <div><strong>Records:</strong> ${records.length}</div>
      <div><strong>DIKs:</strong> ${dikCount}</div>
    </div>
  `;
}

function renderTenantRecordCard(tenantId, record) {
  const rawPayload = jsonBlock(record.raw_payload || {});
  const normalizedPayload = jsonBlock(record.normalized_payload || {});
  const dikMap = jsonBlock(record.dik_map || {});
  const behaviors = renderBehaviors(record.behaviors || []);
  const recipeLabel = record.recipes && record.recipes.length ? record.recipes.join(", ") : "—";
  const entityType = record.entity_type || "—";
  const linkTarget = record.link_target ? `<code>${record.link_target}</code>` : "—";
  const dikCount = Object.keys(record.dik_map || {}).length;
  const behaviorCount = Array.isArray(record.behaviors) ? record.behaviors.length : 0;

  return `
    <article class="asset-card">
      <header>
        <h4>${tenantId}</h4>
        <span>Entity: ${entityType}</span>
        <span>Recipes: ${recipeLabel}</span>
      </header>
      <div class="asset-card-columns">
        <div class="asset-card-column">
          <h5>Raw Payload</h5>
          ${rawPayload}
        </div>
        <div class="asset-card-column">
          <h5>Normalized</h5>
          ${normalizedPayload}
        </div>
        <div class="asset-card-column">
          <h5>Hashed DIKs</h5>
          ${dikMap}
        </div>
        <div class="asset-card-column">
          <h5>Record Metadata</h5>
          <ul class="record-meta">
            <li><strong>Entity Type:</strong> ${entityType}</li>
            <li><strong>Link Target:</strong> ${linkTarget}</li>
            <li><strong>DIKs:</strong> ${dikCount}</li>
            <li><strong>Behaviors:</strong> ${behaviorCount}</li>
          </ul>
        </div>
      </div>
      <div class="asset-card-behaviors">
        <h5>Behaviors</h5>
        ${behaviors}
      </div>
    </article>
  `;
}

function renderAssetTenantTabs(assetId, records) {
  if (!assetId || !records.length) {
    assetTabs.classList.add("hidden");
    assetTabButtons.innerHTML = "";
    assetTabContent.innerHTML = "";
    return;
  }

  const grouped = new Map();
  records.forEach(({ tenantId, record }) => {
    const list = grouped.get(tenantId) || [];
    list.push(record);
    grouped.set(tenantId, list);
  });

  const tenants = Array.from(grouped.keys()).sort();
  assetTabs.classList.remove("hidden");
  assetTabButtons.innerHTML = tenants
    .map((tenantId, idx) => `<button type="button" data-tenant="${tenantId}" class="${idx === 0 ? "active" : ""}">${tenantId}</button>`)
    .join("");

  assetTabContent.innerHTML = tenants
    .map((tenantId, idx) => {
      const panels = grouped.get(tenantId).map((record) => renderTenantRecordCard(tenantId, record)).join("");
      return `<div class="asset-tab-panel ${idx === 0 ? "active" : ""}" data-tenant="${tenantId}">${panels}</div>`;
    })
    .join("");
}

function renderAssetInfoPanel(assetId, records) {
  if (!assetId || !records.length) {
    assetInfo.classList.add("placeholder");
    assetInfo.innerHTML = "<p>Select an asset to explore its linked tenants and identifiers.</p>";
    assetTabs.classList.add("hidden");
    assetTabButtons.innerHTML = "";
    assetTabContent.innerHTML = "";
    return;
  }

  renderAssetSummaryPanel(assetId, records);
  renderAssetTenantTabs(assetId, records);
}

function updateLegend(recipes) {
  if (!recipes.size) {
    legendRecipes.innerHTML = "";
    return;
  }
  const chips = Array.from(recipes)
    .sort()
    .map(
      (recipe) => `
        <span class="recipe-chip">
          <span class="swatch" style="background:${colorForRecipe(recipe)}"></span>
          ${formatRecipeLabel(recipe)}
        </span>
      `
    )
    .join("");
  legendRecipes.innerHTML = chips;
}

function renderRecipeFilters() {
  if (!availableRecipes.size) {
    recipeFilters.classList.add("placeholder");
    recipeFilters.innerHTML = "<p>No recipe edges yet.</p>";
    return;
  }

  recipeFilters.classList.remove("placeholder");
  const items = Array.from(availableRecipes)
    .sort()
    .map((recipe) => {
      const checked = activeRecipes.has(recipe) ? "checked" : "";
      return `
        <label>
          <input type="checkbox" data-recipe="${recipe}" ${checked} />
          <span class="swatch" style="background:${colorForRecipe(recipe)}"></span>
          ${formatRecipeLabel(recipe)}
        </label>
      `;
    })
    .join("");

  recipeFilters.innerHTML = `
    ${items}
    <div class="filter-actions">
      <button type="button" data-action="select-all">Select All</button>
      <button type="button" data-action="clear-all">Clear</button>
    </div>
  `;
}

function renderTenantFilters() {
  if (!availableTenants.size) {
    tenantFilters.classList.add("placeholder");
    tenantFilters.innerHTML = "<p>No tenant data yet.</p>";
    return;
  }

  tenantFilters.classList.remove("placeholder");
  const tenants = Array.from(availableTenants).sort();
  const items = tenants
    .map((tenantId) => {
      const checked = activeTenants.has(tenantId) ? "checked" : "";
      return `
        <label>
          <input type="checkbox" data-tenant="${tenantId}" ${checked} />
          <span class="swatch" style="background:#1f6feb"></span>
          ${tenantId}
        </label>
      `;
    })
    .join("");

  tenantFilters.innerHTML = `
    ${items}
    <div class="filter-actions">
      <button type="button" data-action="tenant-select-all">Select All</button>
      <button type="button" data-action="tenant-first">First Tenant</button>
      <button type="button" data-action="tenant-first-three">First 3</button>
      <button type="button" data-action="tenant-clear">Clear</button>
    </div>
  `;
}

function updateTenantControls(tenants) {
  availableTenants = new Set(tenants);
  if (!activeTenants.size || !Array.from(activeTenants).some((tenant) => availableTenants.has(tenant))) {
    activeTenants = new Set(availableTenants);
  }
  renderTenantFilters();
}

function updateRecipeControls(recipes) {
  availableRecipes = new Set(recipes);
  if (!activeRecipes.size || !Array.from(activeRecipes).some((recipe) => availableRecipes.has(recipe))) {
    activeRecipes = new Set(availableRecipes);
  }
  updateLegend(availableRecipes);
  renderRecipeFilters();
}

function buildAssetSubgraph(assetId, records) {
  if (!assetId) {
    return { nodes: [], links: [] };
  }

  const nodeMap = new Map();
  const edges = [];
  const edgeSet = new Set();

  const addNode = (id, data) => {
    if (!id) {
      return null;
    }
    if (!nodeMap.has(id)) {
      const copy = { id, ...data };
      if (copy.recipes && !Array.isArray(copy.recipes)) {
        copy.recipes = Array.from(copy.recipes);
      }
      if (copy.entity_type && !copy.entity_types) {
        copy.entity_types = [copy.entity_type];
      } else if (Array.isArray(copy.entity_types)) {
        copy.entity_types = copy.entity_types.filter(Boolean);
        if (copy.entity_types.length && !copy.entity_type) {
          copy.entity_type = copy.entity_types[0];
        }
      } else {
        copy.entity_types = [];
      }
      nodeMap.set(id, copy);
    } else {
      const existing = nodeMap.get(id);
      if (data.type && !existing.type) {
        existing.type = data.type;
      }
      if (data.label && !existing.label) {
        existing.label = data.label;
      }
      if (data.entity_type && !existing.entity_type) {
        existing.entity_type = data.entity_type;
      }
      const mergedTypes = new Set(existing.entity_types || []);
      if (Array.isArray(data.entity_types)) {
        data.entity_types.filter(Boolean).forEach((value) => mergedTypes.add(value));
      } else if (data.entity_type) {
        mergedTypes.add(data.entity_type);
      }
      existing.entity_types = Array.from(mergedTypes);
      if (!existing.entity_type && existing.entity_types.length) {
        existing.entity_type = existing.entity_types[0];
      }
      if (data.recipes) {
        const current = new Set(existing.recipes || []);
        data.recipes.forEach((recipe) => current.add(recipe));
        existing.recipes = Array.from(current);
        if (existing.type === "dik") {
          existing.label = `${existing.recipes.map((r) => r.toUpperCase()).join(" / ")} DIK`;
        }
      }
    }
    return nodeMap.get(id);
  };

  const addEdge = (source, target, type, metadata = {}) => {
    if (!source || !target) {
      return;
    }
    const key = `${source}|${target}|${type}`;
    if (edgeSet.has(key)) {
      return;
    }
    edgeSet.add(key);
    edges.push({ source, target, type, metadata });
  };

  const assetEntityTypes = new Set();

  addNode(assetId, { type: "asset", label: assetId.split("::").slice(-1)[0] });

  const tenantNodes = new Set();

  records.forEach(({ tenantId, record }) => {
    const recordEntityType = record.entity_type || null;
    if (recordEntityType) {
      assetEntityTypes.add(recordEntityType);
    }
    const tenantNodeId = `tenant::${tenantId}`;
    if (!tenantNodes.has(tenantNodeId)) {
      tenantNodes.add(tenantNodeId);
      addNode(tenantNodeId, {
        type: "tenant",
        label: tenantId,
        entity_type: recordEntityType,
        entity_types: recordEntityType ? [recordEntityType] : [],
      });
    } else if (recordEntityType) {
      addNode(tenantNodeId, { entity_type: recordEntityType, entity_types: [recordEntityType] });
    }

    const recordId = record.record_id || `${tenantId}::${assetId}`;
    const dikIds = [];

    Object.entries(record.dik_map || {}).forEach(([recipe, dikValue]) => {
      if (!dikValue) {
        return;
      }
      const node = addNode(dikValue, {
        type: "dik",
        label: `${recipe.toUpperCase()} DIK`,
        recipes: [recipe],
        tenant_id: tenantId,
        entity_type: recordEntityType,
        entity_types: recordEntityType ? [recordEntityType] : [],
      });
      if (node && node.type === "dik") {
        node.recipes = node.recipes || [];
        if (!node.recipes.includes(recipe)) {
          node.recipes.push(recipe);
        }
        node.label = `${node.recipes.map((r) => r.toUpperCase()).join(" / ")} DIK`;
      }
      dikIds.push(dikValue);
      addEdge(assetId, dikValue, "ASSET::dik", { recipe, tenant_id: tenantId, entity_type: recordEntityType });
      addEdge(dikValue, tenantNodeId, "TENANT::membership", {
        tenant_id: tenantId,
        entity_type: recordEntityType,
      });
    });

    for (let i = 0; i < dikIds.length; i += 1) {
      for (let j = i + 1; j < dikIds.length; j += 1) {
        addEdge(dikIds[i], dikIds[j], "RECORD::cluster", {
          record_id: recordId,
          tenant_id: tenantId,
          entity_type: recordEntityType,
        });
      }
    }
  });

  if (assetEntityTypes.size) {
    const assetNode = nodeMap.get(assetId);
    if (assetNode) {
      const merged = new Set(assetNode.entity_types || []);
      assetEntityTypes.forEach((value) => merged.add(value));
      const mergedList = Array.from(merged);
      assetNode.entity_types = mergedList;
      if (!assetNode.entity_type && mergedList.length) {
        assetNode.entity_type = mergedList[0];
      }
    }
  }

  const nodes = Array.from(nodeMap.values()).map((node) => {
    const copy = {
      ...node,
      recipes: node.recipes || [],
    };
    if (node.assets instanceof Set) {
      copy.assets = Array.from(node.assets);
    }
    if (node.record_ids instanceof Set) {
      copy.record_ids = Array.from(node.record_ids);
    }
    return copy;
  });

  return { nodes, links: edges };
}

function renderAssetGraph(canvasEl, data) {
  if (!d3Instance) {
    canvasEl.innerHTML = '<div class="placeholder"><p>D3 failed to load.</p></div>';
    return;
  }
  if (!data.links.length) {
    canvasEl.innerHTML = '<div class="placeholder"><p>No connections for this asset.</p></div>';
    return;
  }

  canvasEl.innerHTML = "";
  const width = canvasEl.clientWidth || 720;
  const height = canvasEl.clientHeight || 480;
  const nodes = data.nodes.map((node) => ({ ...node }));
  const links = data.links.map((link) => ({ ...link }));

  const svg = d3Instance
    .select(canvasEl)
    .append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("preserveAspectRatio", "xMidYMid meet");

  const container = svg.append("g");
  const zoom = d3Instance
    .zoom()
    .scaleExtent([0.3, 6])
    .on("zoom", (event) => container.attr("transform", event.transform));

  svg.call(zoom);

  const link = container
    .append("g")
    .attr("stroke-linecap", "round")
    .selectAll("line")
    .data(links)
    .join("line")
    .attr("class", "graph-link")
    .attr("stroke", (d) => {
      const recipe = d.metadata?.recipe;
      if (recipe) {
        return colorForRecipe(recipe);
      }
      if (d.type === "TENANT::asset") {
        return "#0f172a";
      }
      if (d.type === "TENANT::local") {
        return "#1f6feb";
      }
      if (d.type === "TENANT::membership") {
        return "#94a3b8";
      }
      if (d.type === "ASSET::dik") {
        return "#0f172a";
      }
      if (d.type === "ENTITY::dik") {
        return "#2563eb";
      }
      if (d.type === "ENTITY::behavior") {
        return "#f97316";
      }
      if (d.type === "RECORD::cluster") {
        return "#94a3b8";
      }
      if (d.type === "PERSON::record") {
        return "#0f172a";
      }
      if (d.type === "RECORD::dik") {
        return "#2563eb";
      }
      if (d.type === "RECORD::behavior") {
        return "#f97316";
      }
      return colorForRecipe(null);
    })
    .attr("stroke-width", 2)
    .attr("stroke-opacity", 0.85);

  link.append("title").text((d) => {
    const recipe = d.metadata?.recipe ? ` (${d.metadata.recipe})` : "";
    return `${d.source} → ${d.target}${recipe}`;
  });

  const nodeGroup = container
    .append("g")
    .selectAll("g")
    .data(nodes)
    .join("g")
    .attr("class", (d) => `graph-node ${d.type || "unknown"}`);

  nodeGroup
    .append("circle")
    .attr("r", (d) => {
      if (d.type === "asset" || d.type === "person") {
        return 24;
      }
      if (d.type === "tenant" || d.type === "tenant_asset" || d.type === "record") {
        return 18;
      }
      if (d.type === "behavior") {
        return 12;
      }
      return 14;
    })
    .attr("fill", (d) => {
      if (d.type === "asset") {
        return "#0d9488";
      }
      if (d.type === "person") {
        return "#0f766e";
      }
      if (d.type === "tenant") {
        return "#1f6feb";
      }
      if (d.type === "tenant_asset") {
        return "#facc15";
      }
      if (d.type === "record") {
        return "#334155";
      }
      if (d.type === "behavior") {
        return "#f97316";
      }
      if (d.type === "link") {
        return "#f97316";
      }
      const recipe = Array.isArray(d.recipes) && d.recipes.length ? d.recipes[0] : null;
      return colorForRecipe(recipe);
    });

  nodeGroup
    .append("text")
    .attr("class", "graph-node-label")
    .attr("dy", (d) => (d.type === "asset" || d.type === "person" ? 30 : 24))
    .text((d) => {
      if (d.label) {
        return d.label.toString().slice(0, 24);
      }
      if (d.type === "dik" && Array.isArray(d.recipes) && d.recipes.length) {
        return `${d.recipes[0].toUpperCase()} DIK`;
      }
      return d.id.slice(0, 12);
    });

  nodeGroup.append("title").text((d) => {
    const baseType =
      d.type === "asset"
        ? "Asset"
        : d.type === "link"
          ? "Derived Link"
          : d.type === "record"
            ? "Record"
            : d.type === "behavior"
              ? "Behavior"
              : d.type === "person"
                ? "Entity"
                : "DIK";
    const identifier = d.type === "record" && d.record_id ? d.record_id : d.id;
    const lines = [`${baseType}: ${identifier}`];
    if (d.asset_label) {
      lines.push(`Asset Label: ${d.asset_label}`);
    }
    if (d.tenant_id) {
      lines.push(`Tenant: ${d.tenant_id}`);
    }
    if (Array.isArray(d.entity_types) && d.entity_types.length) {
      lines.push(`Entity Types: ${d.entity_types.join(", ")}`);
    } else if (d.entity_type) {
      lines.push(`Entity Type: ${d.entity_type}`);
    }
    if (Array.isArray(d.recipes) && d.recipes.length) {
      lines.push(`Recipes: ${d.recipes.join(", ")}`);
    }
    if (d.type === "person") {
      if (typeof d.record_count === "number") {
        lines.push(`Records: ${d.record_count}`);
      }
      if (typeof d.behavior_count === "number") {
        lines.push(`Behaviors: ${d.behavior_count}`);
      }
      if (Array.isArray(d.asset_ids) && d.asset_ids.length) {
        lines.push(`Assets: ${d.asset_ids.join(", ")}`);
      }
      if (Array.isArray(d.behaviors) && d.behaviors.length) {
        lines.push("Behavior samples:");
        d.behaviors.slice(0, 3).forEach((behavior) => {
          if (!behavior) {
            return;
          }
          const type = behavior.type || "event";
          const detail = behavior.detail ? ` — ${behavior.detail}` : "";
          let timestamp = "";
          if (behavior.timestamp) {
            const date = new Date(Number(behavior.timestamp) * 1000);
            if (!Number.isNaN(date.valueOf())) {
              timestamp = ` @ ${date.toISOString().slice(0, 16)}`;
            }
          }
          lines.push(` • ${type}${detail}${timestamp}`);
        });
      }
    }
    if (d.type === "record") {
      if (typeof d.dik_count === "number") {
        lines.push(`DIKs: ${d.dik_count}`);
      }
      if (Array.isArray(d.dik_ids) && d.dik_ids.length && d.dik_ids.length <= 6) {
        lines.push(`DIK IDs: ${d.dik_ids.join(", ")}`);
      }
    }
    if (d.type === "behavior" && d.behavior) {
      lines.push(`Detail: ${d.behavior.detail || "—"}`);
      if (d.behavior.timestamp) {
        lines.push(`Timestamp: ${new Date(d.behavior.timestamp * 1000).toISOString()}`);
      }
    }
    return lines.join("\n");
  });

  const simulation = d3Instance
    .forceSimulation(nodes)
    .force(
      "link",
      d3Instance
        .forceLink(links)
        .id((d) => d.id)
        .distance((d) => (d.type && d.type.startsWith("TENANT::") ? 80 : 110))
        .strength(0.7)
    )
    .force("charge", d3Instance.forceManyBody().strength(-180))
    .force("center", d3Instance.forceCenter(width / 2, height / 2))
    .force("collision", d3Instance.forceCollide().radius((d) => (d.type === "asset" ? 30 : 20)));

  const drag = d3Instance
    .drag()
    .on("start", (event) => {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      event.subject.fx = event.subject.x;
      event.subject.fy = event.subject.y;
    })
    .on("drag", (event) => {
      event.subject.fx = event.x;
      event.subject.fy = event.y;
    })
    .on("end", (event) => {
      if (!event.active) simulation.alphaTarget(0);
      event.subject.fx = null;
      event.subject.fy = null;
    });

  nodeGroup.call(drag);

  simulation.on("tick", () => {
    link
      .attr("x1", (d) => d.source.x)
      .attr("y1", (d) => d.source.y)
      .attr("x2", (d) => d.target.x)
      .attr("y2", (d) => d.target.y);

    nodeGroup.attr("transform", (d) => `translate(${d.x},${d.y})`);
  });
}

function buildTenantPersonGraph(tenantId, entityType, linkTarget, entries) {
  if (!entries.length) {
    return { nodes: [], links: [] };
  }

  const nodeMap = new Map();
  const edges = [];
  const edgeSet = new Set();

  const addNode = (id, data) => {
    if (!id) {
      return null;
    }
    if (!nodeMap.has(id)) {
      const copy = { id, ...data };
      if (copy.recipes && !Array.isArray(copy.recipes)) {
        copy.recipes = Array.from(copy.recipes);
      }
      if (copy.entity_type && !copy.entity_types) {
        copy.entity_types = [copy.entity_type];
      } else if (Array.isArray(copy.entity_types)) {
        copy.entity_types = copy.entity_types.filter(Boolean);
        if (copy.entity_types.length && !copy.entity_type) {
          copy.entity_type = copy.entity_types[0];
        }
      } else {
        copy.entity_types = [];
      }
      nodeMap.set(id, copy);
    } else {
      const existing = nodeMap.get(id);
      if (data.type && !existing.type) {
        existing.type = data.type;
      }
      if (data.label && !existing.label) {
        existing.label = data.label;
      }
      if (data.entity_type && !existing.entity_type) {
        existing.entity_type = data.entity_type;
      }
      const mergedTypes = new Set(existing.entity_types || []);
      if (Array.isArray(data.entity_types)) {
        data.entity_types.filter(Boolean).forEach((value) => mergedTypes.add(value));
      } else if (data.entity_type) {
        mergedTypes.add(data.entity_type);
      }
      existing.entity_types = Array.from(mergedTypes);
      if (!existing.entity_type && existing.entity_types.length) {
        existing.entity_type = existing.entity_types[0];
      }
      if (data.recipes) {
        const current = new Set(existing.recipes || []);
        data.recipes.forEach((recipe) => current.add(recipe));
        existing.recipes = Array.from(current);
        if (existing.type === "dik") {
          existing.label = `${existing.recipes.map((r) => r.toUpperCase()).join(" / ")} DIK`;
        }
      }
    }
    return nodeMap.get(id);
  };

  const addEdge = (source, target, type, metadata = {}) => {
    if (!source || !target) {
      return;
    }
    const key = `${source}|${target}|${type}`;
    if (edgeSet.has(key)) {
      return;
    }
    edgeSet.add(key);
    edges.push({ source, target, type, metadata });
  };

  const labelBase = entityType ? `${entityType}:${linkTarget}` : linkTarget;
  const entityId = `entity::${tenantId}::${linkTarget}`;
  addNode(entityId, {
    type: entityType || "entity",
    label: labelBase,
    entity_type: entityType || null,
    entity_types: entityType ? [entityType] : [],
  });

  entries.forEach(({ record, index }) => {
    const recordIndex = typeof index === "number" ? index : 0;
    const recordEntityType = record.entity_type || entityType || null;
    const fallbackId = `${tenantId}::${linkTarget}::${recordIndex}`;
    const recordId = record.record_id || fallbackId;
    const recordNodeId = `record::${recordId}`;
    const recordLabel =
      record.asset_label ||
      (record.entity_type ? `${record.entity_type} • ${recordIndex + 1}` : `Record ${recordIndex + 1}`);
    const recordRecipes = new Set(record.recipes || []);
    const recordNode = addNode(recordNodeId, {
      type: "record",
      label: recordLabel,
      tenant_id: tenantId,
      record_id: recordId,
      asset_label: record.asset_label,
      entity_type: recordEntityType,
      entity_types: recordEntityType ? [recordEntityType] : [],
      recipes: Array.from(recordRecipes),
    });
    if (recordNode) {
      const mergedRecipes = new Set([...(recordNode.recipes || []), ...recordRecipes]);
      recordNode.recipes = Array.from(mergedRecipes);
      recordNode.record_index = recordIndex;
    }

    addEdge(entityId, recordNodeId, "PERSON::record", {
      tenant_id: tenantId,
      record_id: recordId,
      entity_type: recordEntityType,
    });

    const recordDikIds = new Set();

    Object.entries(record.dik_map || {}).forEach(([recipe, dikValue]) => {
      if (!dikValue) {
        return;
      }
      const node = addNode(dikValue, {
        type: "dik",
        label: `${recipe.toUpperCase()} DIK`,
        recipes: [recipe],
        tenant_id: tenantId,
        entity_type: recordEntityType,
        entity_types: recordEntityType ? [recordEntityType] : [],
      });
      if (node && node.type === "dik") {
        node.recipes = node.recipes || [];
        if (!node.recipes.includes(recipe)) {
          node.recipes.push(recipe);
        }
        node.label = `${node.recipes.map((r) => r.toUpperCase()).join(" / ")} DIK`;
        const existingRecordIds = new Set(node.record_ids || []);
        existingRecordIds.add(recordId);
        node.record_ids = Array.from(existingRecordIds);
      }
      recordDikIds.add(dikValue);
      addEdge(recordNodeId, dikValue, "RECORD::dik", {
        recipe,
        record_id: recordId,
        tenant_id: tenantId,
        entity_type: recordEntityType,
      });
    });

    if (recordNode) {
      recordNode.dik_count = recordDikIds.size;
      recordNode.dik_ids = Array.from(recordDikIds);
    }

    (record.behaviors || []).forEach((behavior, behaviorIndex) => {
      const behaviorId = `behavior::${tenantId}::${linkTarget}::${recordId}::${behaviorIndex}`;
      const label = `${behavior.type} • ${new Date(behavior.timestamp * 1000).toISOString().slice(0, 16)}`;
      addNode(behaviorId, {
        type: "behavior",
        label,
        behavior,
        entity_type: recordEntityType,
        entity_types: recordEntityType ? [recordEntityType] : [],
      });
      addEdge(recordNodeId, behaviorId, "RECORD::behavior", {
        record_id: recordId,
        tenant_id: tenantId,
        entity_type: recordEntityType,
        ...behavior,
      });
    });
  });

  const nodes = Array.from(nodeMap.values()).map((node) => {
    const copy = {
      ...node,
      recipes: node.recipes || [],
    };
    if (node.record_ids instanceof Set) {
      copy.record_ids = Array.from(node.record_ids);
    }
    if (node.dik_ids instanceof Set) {
      copy.dik_ids = Array.from(node.dik_ids);
    }
    return copy;
  });

  return { nodes, links: edges };
}

function renderTenantPersonGraph(tenantId, linkTarget) {
  const container = document.getElementById(`tenant-graph-${tenantId}`);
  if (!container) {
    return;
  }
  if (!linkTarget) {
    container.innerHTML = '<div class="placeholder">Select a record above to visualize the entity graph.</div>';
    return;
  }
  const entries = collectTenantRecords(tenantId, linkTarget);
  if (!entries.length) {
    container.innerHTML = '<div class="placeholder">No records found for this entity.</div>';
    return;
  }

  const defaultEntityType = entries[0].entityType || "entity";
  const summaryEntityTypes = new Set(
    entries
      .map((entry) => entry.record?.entity_type || entry.entityType || null)
      .filter((value) => Boolean(value))
  );
  const graphEntityType = summaryEntityTypes.size ? Array.from(summaryEntityTypes)[0] : defaultEntityType;
  const graphData = buildTenantPersonGraph(tenantId, graphEntityType, linkTarget, entries);
  const summaryEntityLabel = summaryEntityTypes.size
    ? Array.from(summaryEntityTypes).join(", ")
    : graphEntityType;
  container.innerHTML = `
    <div class="tenant-graph-summary"><strong>${summaryEntityLabel}:${linkTarget}</strong> • ${entries.length} record(s) • ${graphData.nodes.length} nodes • ${graphData.links.length} edges</div>
    <div class="tenant-graph-canvas"></div>
  `;

  const canvas = container.querySelector(".tenant-graph-canvas");
  renderAssetGraph(canvas, graphData);
}
function nodeLabel(nodeId) {
  const node = network.nodes.find((n) => n.id === nodeId);
  return node ? node.label || node.id : nodeId;
}


function renderAssetSubgraph(assetId) {
  selectedAssetId = assetId;
  if (!assetId) {
    assetInfo.classList.add("placeholder");
    assetInfo.innerHTML = "<p>Select an asset to explore its linked tenants and identifiers.</p>";
    assetTabs.classList.add("hidden");
    assetTabButtons.innerHTML = "";
    assetTabContent.innerHTML = "";
    assetCanvas.innerHTML = "<div class=\"placeholder\"><p>No asset selected.</p></div>";
    return;
  }

  const records = collectAssetRecords(assetId);
  renderAssetInfoPanel(assetId, records);
  if (!records.length) {
    assetCanvas.innerHTML = "<div class=\"placeholder\"><p>No tenant contributions for this asset.</p></div>";
    return;
  }
  const subgraph = buildAssetSubgraph(assetId, records);
  renderAssetGraph(assetCanvas, subgraph);
}

function filterNetworkData(networkData) {
  const allNodes = networkData.nodes || [];
  const allLinks = networkData.links || [];

  const recipeFilterActive = availableRecipes.size > 0;
  if (recipeFilterActive && activeRecipes.size === 0) {
    return { nodes: [], links: [], filteredOut: true, assetIds: new Set() };
  }

  const tenantFilterActive = availableTenants.size > 0;
  if (tenantFilterActive && activeTenants.size === 0) {
    return { nodes: [], links: [], filteredOut: true, assetIds: new Set() };
  }

  const nodeIndex = new Map(allNodes.map((node) => [node.id, node]));
  const filteredLinks = [];

  for (const link of allLinks) {
    const metadata = link.metadata || {};
    const edgeRecipes = recipesFromMetadata(metadata);
    if (recipeFilterActive) {
      if (!edgeRecipes.length) {
        continue;
      }
      const matchesRecipe = edgeRecipes.some((recipe) => activeRecipes.has(recipe));
      if (!matchesRecipe) {
        continue;
      }
    }

    const sourceId = typeof link.source === "object" ? link.source.id : link.source;
    const targetId = typeof link.target === "object" ? link.target.id : link.target;
    const sourceNode = nodeIndex.get(sourceId);
    const targetNode = nodeIndex.get(targetId);
    if (!sourceNode || !targetNode) {
      continue;
    }

    if (!showAssetNodes && (sourceNode.type === "asset" || targetNode.type === "asset")) {
      continue;
    }

    if (tenantFilterActive && activeTenants.size) {
      const sourceAllowed = !sourceNode.tenant_id || activeTenants.has(sourceNode.tenant_id);
      const targetAllowed = !targetNode.tenant_id || activeTenants.has(targetNode.tenant_id);
      if (!sourceAllowed && !targetAllowed) {
        continue;
      }
    }

    filteredLinks.push({ ...link, source: sourceId, target: targetId });
  }

  const nodeIds = new Set();
  filteredLinks.forEach((link) => {
    nodeIds.add(link.source);
    nodeIds.add(link.target);
  });

  const filteredNodes = [];
  const assetIds = new Set();
  nodeIds.forEach((nodeId) => {
    const node = nodeIndex.get(nodeId);
    if (!node) {
      return;
    }
    if (!showAssetNodes && node.type === "asset") {
      return;
    }
    filteredNodes.push({ ...node });
    if (node.type === "asset") {
      assetIds.add(node.id);
    }
  });

  const filteredOut = filteredLinks.length === 0 && (recipeFilterActive || tenantFilterActive);

  return {
    nodes: filteredNodes,
    links: filteredLinks,
    filteredOut,
    assetIds,
  };
}

function setHighlight(nodeId, nodeDatum = null) {
  if (!nodeId || nodeId === highlightedNodeId) {
    highlightedNodeId = null;
    selectedPersonNodeData = null;
    selectedAssetNodeData = null;
  } else {
    highlightedNodeId = nodeId;
    if (nodeDatum && nodeDatum.type === "person") {
      selectedPersonNodeData = {
        id: nodeDatum.id,
        label: nodeDatum.label,
        tenant_id: nodeDatum.tenant_id,
        asset_ids: Array.isArray(nodeDatum.asset_ids) ? [...nodeDatum.asset_ids] : [],
        recipes: Array.isArray(nodeDatum.recipes) ? [...nodeDatum.recipes] : [],
        entity_types: Array.isArray(nodeDatum.entity_types) ? [...nodeDatum.entity_types] : [],
        entity_type: nodeDatum.entity_type,
        record_count: nodeDatum.record_count,
        behavior_count: nodeDatum.behavior_count,
        behaviors: Array.isArray(nodeDatum.behaviors) ? [...nodeDatum.behaviors] : [],
        behavior_types: Array.isArray(nodeDatum.behavior_types) ? [...nodeDatum.behavior_types] : [],
      };
      selectedAssetNodeData = null;
    } else if (nodeDatum && nodeDatum.type === "asset") {
      selectedAssetNodeData = {
        id: nodeDatum.id,
        label: nodeDatum.label,
        dik_count: nodeDatum.dik_count,
        behaviors: Array.isArray(nodeDatum.behaviors) ? [...nodeDatum.behaviors] : [],
        behavior_count: nodeDatum.behavior_count,
        tenants: Array.isArray(nodeDatum.tenants) ? [...nodeDatum.tenants] : [],
      };
      selectedPersonNodeData = null;
    } else {
      selectedPersonNodeData = null;
      selectedAssetNodeData = null;
    }
  }

  updateGraphHighlight();

  updateSelectionPanel(latestGraphSummary?.assets || []);
}

function updateGraphHighlight() {
  if (!currentNodeSelection || !currentLinkSelection) {
    return;
  }

  const highlightActive = Boolean(highlightedNodeId);
  const connectedNodeIds = new Set();

  if (highlightActive) {
    connectedNodeIds.add(highlightedNodeId);
    (currentGraphData.links || []).forEach((edge) => {
      const sourceId = typeof edge.source === "object" ? edge.source.id : edge.source;
      const targetId = typeof edge.target === "object" ? edge.target.id : edge.target;
      if (sourceId === highlightedNodeId || targetId === highlightedNodeId) {
        if (sourceId) {
          connectedNodeIds.add(sourceId);
        }
        if (targetId) {
          connectedNodeIds.add(targetId);
        }
      }
    });
  }

  currentNodeSelection
    .classed("highlighted", (d) => highlightActive && d.id === highlightedNodeId)
    .classed("dimmed", (d) => highlightActive && !connectedNodeIds.has(d.id));

  currentLinkSelection
    .classed("highlighted", (d) => {
      const sourceId = typeof d.source === "object" ? d.source.id : d.source;
      const targetId = typeof d.target === "object" ? d.target.id : d.target;
      return highlightActive && (sourceId === highlightedNodeId || targetId === highlightedNodeId);
    })
    .classed("dimmed", (d) => {
      if (!highlightActive) {
        return false;
      }
      const sourceId = typeof d.source === "object" ? d.source.id : d.source;
      const targetId = typeof d.target === "object" ? d.target.id : d.target;
      return sourceId !== highlightedNodeId && targetId !== highlightedNodeId;
    });
}

function renderGraphNetwork(filtered = { nodes: [], links: [], filteredOut: false, assetIds: new Set() }) {
  if (!d3Instance) {
    if (graphPlaceholder) {
      graphPlaceholder.classList.remove("hidden");
      graphPlaceholder.innerHTML = "<p>D3 failed to load. Check your network or refresh.</p>";
    }
    return;
  }

  const { nodes, links, filteredOut, assetIds } = filtered;

  if (!links.length) {
    const message = filteredOut
      ? "<p>No edges match the selected filters. Enable a recipe to visualize connections.</p>"
      : "<p>Graph edges will appear once ingestions have been processed.</p>";
    if (graphPlaceholder) {
      graphPlaceholder.classList.remove("hidden");
      graphPlaceholder.innerHTML = message;
    }
    d3Instance.select(graphCanvas).selectAll("svg").remove();
    if (graphSelection) {
      graphSelection.classList.add("hidden");
      graphSelection.innerHTML = "";
    }
    currentNodeSelection = null;
    currentLinkSelection = null;
    currentGraphData = { nodes: [], links: [] };
    return;
  }

  if (graphPlaceholder) {
    graphPlaceholder.classList.add("hidden");
  }

  d3Instance.select(graphCanvas).selectAll("svg").remove();

  const width = graphCanvas.clientWidth || 900;
  const height = graphCanvas.clientHeight || 600;

  const nodesCopy = nodes.map((node) => ({ ...node }));
  const linksCopy = links.map((link) => ({ ...link }));

  currentGraphData = { nodes: nodesCopy, links: linksCopy };

  const svg = d3Instance
    .select(graphCanvas)
    .append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("preserveAspectRatio", "xMidYMid meet");

  const container = svg.append("g");

  const zoomBehaviour = d3Instance
    .zoom()
    .scaleExtent([0.25, 4])
    .on("zoom", (event) => {
      container.attr("transform", event.transform);
    });

  svg.call(zoomBehaviour);
  zoomHandler = zoomBehaviour;
  svgRoot = svg;
  zoomContainer = container;
  currentDimensions = { width, height };

  svg.on("click", (event) => {
    if (event.target === svg.node()) {
      setHighlight(null);
    }
  });

  const link = container
    .append("g")
    .attr("stroke-linecap", "round")
    .selectAll("line")
    .data(linksCopy)
    .join("line")
    .attr("class", "graph-link")
    .attr("data-type", (d) => d.type || "")
    .attr("stroke", (d) => {
      const recipeName = primaryRecipe(d.metadata);
      if (recipeName) {
        return colorForRecipe(recipeName);
      }
      return colorForRecipe(null);
    })
    .attr("stroke-width", 1.8)
    .attr("stroke-opacity", 0.75)
    .attr("stroke-dasharray", (d) => (typeof d.type === "string" && d.type.startsWith("DERIVED::") ? "4 2" : null));

  currentLinkSelection = link;
  currentLinkSelection.classed("highlighted", false).classed("dimmed", false);

  link.append("title").text((d) => {
    const metadata = d.metadata || {};
    const recipes = recipesFromMetadata(metadata);
    const lines = [`${d.source} → ${d.target}${recipes.length ? ` (${recipes.join(", ")})` : ""}`];
    if (metadata.tenant_id) {
      lines.push(`Tenant: ${metadata.tenant_id}`);
    }
    if (typeof metadata.record_count === "number") {
      lines.push(`Records: ${metadata.record_count}`);
    }
    if (typeof metadata.behavior_count === "number") {
      lines.push(`Behaviors: ${metadata.behavior_count}`);
    }
    const samples = Array.isArray(metadata.behavior_samples) ? metadata.behavior_samples : [];
    if (samples.length) {
      lines.push("Behavior samples:");
      samples.slice(0, 3).forEach((behavior) => {
        if (!behavior) {
          return;
        }
        const type = behavior.type || "event";
        const detail = behavior.detail ? ` — ${behavior.detail}` : "";
        let timestamp = "";
        if (behavior.timestamp) {
          const date = new Date(Number(behavior.timestamp) * 1000);
          if (!Number.isNaN(date.valueOf())) {
            timestamp = ` @ ${date.toISOString().slice(0, 16)}`;
          }
        }
        lines.push(` • ${type}${detail}${timestamp}`);
      });
    }
    return lines.join("\n");
  });

  const nodeGroup = container
    .append("g")
    .selectAll("g")
    .data(nodesCopy)
    .join("g")
    .attr("class", (d) => `graph-node ${d.type || "unknown"}`)
    .on("click", (event, datum) => {
      event.stopPropagation();
      setHighlight(datum.id === highlightedNodeId ? null : datum.id, datum);
    });

  currentNodeSelection = nodeGroup;
  currentNodeSelection.classed("highlighted", false).classed("dimmed", false);

  nodeGroup
    .append("circle")
    .attr("r", (d) => {
      if (d.type === "asset") {
        return 20;
      }
      if (d.type === "person") {
        return 16;
      }
      if (d.type === "link") {
        return 13;
      }
      const recipe = Array.isArray(d.recipes) && d.recipes.length ? d.recipes[0] : null;
      return recipe ? 13 : 11;
    })
    .attr("fill", (d) => {
      if (d.type === "asset") {
        return "#0d9488";
      }
      if (d.type === "person") {
        return "#1d4ed8";
      }
      if (d.type === "link") {
        return "#f97316";
      }
      const recipe = Array.isArray(d.recipes) && d.recipes.length ? d.recipes[0] : null;
      return colorForRecipe(recipe);
    });

  nodeGroup
    .append("text")
    .attr("class", "graph-node-label")
    .attr("dy", (d) => (d.type === "asset" ? 28 : 24))
    .text((d) => {
      if (d.type === "asset") {
        return d.label ? d.label.toString().slice(0, 18) : d.id.slice(0, 18);
      }
      if (d.type === "person") {
        const labelParts = [];
        if (d.tenant_id) {
          labelParts.push(d.tenant_id.toString());
        }
        if (d.label) {
          labelParts.push(d.label.toString());
        }
        const combined = labelParts.length ? labelParts.join(" • ") : d.id;
        return combined.slice(0, 22);
      }
      return d.label ? d.label.toString().toUpperCase() : d.id.slice(0, 6);
    });

  nodeGroup.append("title").text((d) => {
    const baseType =
      d.type === "asset"
        ? "Asset"
        : d.type === "link"
          ? "Derived Link"
          : d.type === "record"
            ? "Record"
            : d.type === "behavior"
              ? "Behavior"
              : d.type === "person"
                ? "Entity"
                : "DIK";
    const identifier = d.type === "record" && d.record_id ? d.record_id : d.id;
    const lines = [`${baseType}: ${identifier}`];
    if (d.asset_label) {
      lines.push(`Asset Label: ${d.asset_label}`);
    }
    if (d.tenant_id) {
      lines.push(`Tenant: ${d.tenant_id}`);
    }
    if (Array.isArray(d.entity_types) && d.entity_types.length) {
      lines.push(`Entity Types: ${d.entity_types.join(", ")}`);
    } else if (d.entity_type) {
      lines.push(`Entity Type: ${d.entity_type}`);
    }
    if (Array.isArray(d.recipes) && d.recipes.length) {
      lines.push(`Recipes: ${d.recipes.join(", ")}`);
    }
    if (d.type === "record") {
      if (typeof d.dik_count === "number") {
        lines.push(`DIKs: ${d.dik_count}`);
      }
      if (Array.isArray(d.dik_ids) && d.dik_ids.length && d.dik_ids.length <= 6) {
        lines.push(`DIK IDs: ${d.dik_ids.join(", ")}`);
      }
    }
    if (d.type === "behavior" && d.behavior) {
      lines.push(`Detail: ${d.behavior.detail || "—"}`);
      if (d.behavior.timestamp) {
        lines.push(`Timestamp: ${new Date(d.behavior.timestamp * 1000).toISOString()}`);
      }
    }
    return lines.join("\n");
  });

  const simulation = d3Instance
    .forceSimulation(nodesCopy)
    .force(
      "link",
      d3Instance
        .forceLink(linksCopy)
        .id((d) => d.id)
        .distance((d) => (primaryRecipe(d.metadata) === "email-phone" ? 140 : 110))
        .strength(0.6)
    )
    .force("charge", d3Instance.forceManyBody().strength(-220))
    .force("center", d3Instance.forceCenter(width / 2, height / 2))
    .force("collision", d3Instance.forceCollide().radius((d) => (d.type === "asset" ? 32 : d.type === "person" ? 26 : 20)));

  const dragBehaviour = d3Instance
    .drag()
    .on("start", (event) => {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      event.subject.fx = event.subject.x;
      event.subject.fy = event.subject.y;
    })
    .on("drag", (event) => {
      event.subject.fx = event.x;
      event.subject.fy = event.y;
    })
    .on("end", (event) => {
      if (!event.active) simulation.alphaTarget(0);
      event.subject.fx = null;
      event.subject.fy = null;
    });

  nodeGroup.call(dragBehaviour);

  updateGraphHighlight();

  simulation.on("tick", () => {
    link
      .attr("x1", (d) => d.source.x)
      .attr("y1", (d) => d.source.y)
      .attr("x2", (d) => d.target.x)
      .attr("y2", (d) => d.target.y);

    nodeGroup.attr("transform", (d) => `translate(${d.x},${d.y})`);
  });

  updateGraphHighlight();
}

function renderGraph(graphSummary = { edge_count: 0, assets: [] }, networkData) {
  latestGraphSummary = graphSummary;
  latestNetworkData = networkData;

  const filtered = filterNetworkData(networkData);
  latestFilteredGraph = filtered;

  const selectedPerson = highlightedNodeId
    ? filtered.nodes.find((node) => node.id === highlightedNodeId && node.type === "person")
    : null;
  const selectedAsset = highlightedNodeId
    ? filtered.nodes.find((node) => node.id === highlightedNodeId && node.type === "asset")
    : null;

  selectedPersonNodeData = selectedPerson
    ? {
        id: selectedPerson.id,
        label: selectedPerson.label,
        tenant_id: selectedPerson.tenant_id,
        asset_ids: Array.isArray(selectedPerson.asset_ids) ? [...selectedPerson.asset_ids] : [],
        recipes: Array.isArray(selectedPerson.recipes) ? [...selectedPerson.recipes] : [],
        entity_types: Array.isArray(selectedPerson.entity_types)
          ? [...selectedPerson.entity_types]
          : [],
        entity_type: selectedPerson.entity_type,
        record_count: selectedPerson.record_count,
        behavior_count: selectedPerson.behavior_count,
        behaviors: Array.isArray(selectedPerson.behaviors) ? [...selectedPerson.behaviors] : [],
        behavior_types: Array.isArray(selectedPerson.behavior_types) ? [...selectedPerson.behavior_types] : [],
      }
    : null;

  selectedAssetNodeData = selectedAsset
    ? {
        id: selectedAsset.id,
        label: selectedAsset.label,
        dik_count: selectedAsset.dik_count,
        behaviors: Array.isArray(selectedAsset.behaviors) ? [...selectedAsset.behaviors] : [],
        behavior_count: selectedAsset.behavior_count,
        tenants: Array.isArray(selectedAsset.tenants) ? [...selectedAsset.tenants] : [],
      }
    : null;

  updateSelectionPanel(graphSummary.assets || []);
  renderGraphNetwork(filtered);
}

function renderAudit(audit = { records: [], event_count: 0 }) {
  if (!audit.event_count) {
    auditView.innerHTML = `
      <div class="placeholder">
        <p>No audit events found. Ingest data to capture provenance.</p>
      </div>
    `;
    return;
  }

  const cards = audit.records
    .map(
      (record) => `
        <article class="audit-card">
          <h3>${record.subject}</h3>
          <div class="tenant-meta">
            ${headerMeta("Action", record.action)}
            ${headerMeta("Metadata Keys", Object.keys(record.metadata || {}).length)}
          </div>
          ${jsonBlock(record.metadata || {})}
        </article>
      `
    )
    .join("");

  auditView.innerHTML = cards;
}

function renderSummary(data, networkData) {
  summary = data;
  network = networkData;
  const recipes = collectAvailableRecipes(networkData);
  updateRecipeControls(recipes);
  const tenants = collectAvailableTenants(data);
  updateTenantControls(tenants);
  populateAssetSelect(networkData);
  renderTenants(data.tenants || []);
  renderGraph(data.graph || {}, networkData);
  renderAudit(data.audit || {});
}

async function handlePopulate() {
  try {
    setStatus("Populating demo data…", "info");
    const seed = Math.floor(Math.random() * 100000);
    const data = await postJson(`/demo/populate?seed=${seed}`);
    const networkData = await fetchNetwork();
    renderSummary(data, networkData);
    setStatus(`Demo dataset loaded (seed ${seed}).`, "success");
  } catch (error) {
    console.error(error);
    setStatus(error.message, "error");
  }
}

async function handleReset() {
  try {
    setStatus("Resetting state…", "info");
    await postJson("/reset");
    summary = null;
    network = { nodes: [], links: [] };
    activeRecipes.clear();
    availableRecipes.clear();
    activeTenants.clear();
    availableTenants.clear();
    selectedAssetId = "";
    highlightedNodeId = null;
    selectedPersonNodeData = null;
    selectedAssetNodeData = null;
    tenantsView.innerHTML = `
      <div class="placeholder">
        <p>State reset. Populate the demo or submit payloads to <code>POST /ingest</code>.</p>
      </div>
    `;
    graphCanvas.innerHTML = `
      <div class="placeholder">
        <p>Graph cleared. Submit new data to rebuild connections.</p>
      </div>
    `;
    if (graphSelection) {
      graphSelection.classList.add("hidden");
      graphSelection.innerHTML = "";
    }
    legendRecipes.innerHTML = "";
    recipeFilters.classList.add("placeholder");
    recipeFilters.innerHTML = "<p>No recipe edges yet.</p>";
    tenantFilters.classList.add("placeholder");
    tenantFilters.innerHTML = "<p>No tenant data yet.</p>";
    if (assetSelect) {
      assetSelect.innerHTML = '<option value="">Select an asset</option>';
    }
    assetTabs.classList.add("hidden");
    assetTabButtons.innerHTML = "";
    assetTabContent.innerHTML = "";
    assetInfo.classList.add("placeholder");
    assetInfo.innerHTML = "<p>Select an asset to explore its linked tenants and identifiers.</p>";
    assetCanvas.innerHTML = "<div class=\"placeholder\"><p>No asset selected.</p></div>";
    auditView.innerHTML = `
      <div class="placeholder">
        <p>Audit trail cleared.</p>
      </div>
    `;
    setStatus("State reset complete.", "success");
  } catch (error) {
    console.error(error);
    setStatus(error.message, "error");
  }
}

async function handleRefresh() {
  try {
    setStatus("Refreshing summary…", "info");
    const [data, networkData] = await Promise.all([fetchSummary(), fetchNetwork()]);
    renderSummary(data, networkData);
    setStatus("Summary refreshed.", "success");
  } catch (error) {
    console.error(error);
    setStatus(error.message, "error");
  }
}

function initialise() {
  tabButtons.forEach((button) => {
    button.addEventListener("click", () => setActiveView(button.dataset.view));
  });

  populateButton.addEventListener("click", handlePopulate);
  resetButton.addEventListener("click", handleReset);
  refreshButton.addEventListener("click", handleRefresh);

  recipeFilters.addEventListener("change", (event) => {
    const input = event.target;
    if (input && input.dataset.recipe) {
      const recipe = input.dataset.recipe;
      if (input.checked) {
        activeRecipes.add(recipe);
      } else {
        activeRecipes.delete(recipe);
      }
      if (summary) {
        renderGraph(summary.graph || { assets: [] }, network);
      }
    }
  });

  recipeFilters.addEventListener("click", (event) => {
    const action = event.target.dataset?.action;
    if (action === "select-all") {
      activeRecipes = new Set(availableRecipes);
      renderRecipeFilters();
      if (summary) {
        renderGraph(summary.graph || { assets: [] }, network);
      }
    } else if (action === "clear-all") {
      activeRecipes.clear();
      renderRecipeFilters();
      if (summary) {
        renderGraph(summary.graph || { assets: [] }, network);
      }
    }
  });

  tenantFilters.addEventListener("change", (event) => {
    const input = event.target;
    if (input && input.dataset.tenant) {
      const tenantId = input.dataset.tenant;
      if (input.checked) {
        activeTenants.add(tenantId);
      } else {
        activeTenants.delete(tenantId);
      }
      if (summary) {
        renderGraph(summary.graph || { assets: [] }, network);
      }
    }
  });

  tenantFilters.addEventListener("click", (event) => {
    const action = event.target.dataset?.action;
    if (!action) {
      return;
    }
    const sortedTenants = Array.from(availableTenants).sort();
    if (action === "tenant-select-all") {
      activeTenants = new Set(availableTenants);
    } else if (action === "tenant-first") {
      activeTenants = new Set(sortedTenants.slice(0, 1));
    } else if (action === "tenant-first-three") {
      activeTenants = new Set(sortedTenants.slice(0, 3));
    } else if (action === "tenant-clear") {
      activeTenants.clear();
    } else {
      return;
    }
    renderTenantFilters();
    if (summary) {
      renderGraph(summary.graph || { assets: [] }, network);
    }
  });

  assetTabButtons.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-tenant]");
    if (!button) {
      return;
    }
    const tenantId = button.dataset.tenant;
    assetTabButtons.querySelectorAll("button").forEach((btn) => {
      btn.classList.toggle("active", btn === button);
    });
    assetTabContent.querySelectorAll(".asset-tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.dataset.tenant === tenantId);
    });
  });

  assetSelect.addEventListener("change", (event) => {
    const assetId = event.target.value;
    renderAssetSubgraph(assetId);
  });

  assetToggle.addEventListener("change", () => {
    showAssetNodes = assetToggle.checked;
    if (summary) {
      renderGraph(summary.graph || { assets: [] }, network);
    }
  });

  graphView.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) {
      return;
    }
    const action = button.dataset.action;
    if (!action) {
      return;
    }
    if (action === "zoom-in") {
      zoomBy(1.2);
    } else if (action === "zoom-out") {
      zoomBy(0.8);
    } else if (action === "zoom-reset") {
      resetZoom();
    }
  });

  handleRefresh().catch((error) => {
    console.error(error);
    setStatus("Unable to load summary. Try populating demo data.", "error");
  });
}

initialise();
