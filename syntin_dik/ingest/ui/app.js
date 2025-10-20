const tenantsView = document.getElementById("tenants-view");
const graphCanvas = document.getElementById("graph-canvas");
const graphAssets = document.getElementById("graph-assets");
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
  "email-phone": "#f59e0b",
  "name-phone": "#ec4899",
};

let summary = null;
let network = { nodes: [], links: [] };
let availableRecipes = new Set();
let activeRecipes = new Set();
let availableTenants = new Set();
let activeTenants = new Set();
let showAssetNodes = true;
let highlightedNodeId = null;
let highlightedAssetId = null;
let zoomHandler = null;
let svgRoot = null;
let zoomContainer = null;
let currentDimensions = { width: 900, height: 600 };
let selectedAssetId = "";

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
        const targets = record.edge_targets || {};
        return `
          <tr>
            <td>${record.asset_label ?? "—"}</td>
            <td><code>${record.link_target ?? "—"}</code></td>
            <td>${Array.isArray(record.recipes) ? record.recipes.join(", ") : "—"}</td>
            <td>${jsonBlock(record.raw_payload || {})}</td>
            <td>${jsonBlock(record.normalized_payload || {})}</td>
            <td>${jsonBlock(record.dik_map || {})}</td>
            <td>${Object.keys(targets).length ? jsonBlock(targets) : "—"}</td>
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
                <th>Raw Payload</th>
                <th>Normalized Payload</th>
                <th>DIKs</th>
                <th>Edge Targets</th>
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

function renderGraphAssets(assets = [], visibleAssetIds = null) {
  const assetSet = visibleAssetIds instanceof Set ? visibleAssetIds : null;
  const filteredAssets = assetSet
    ? assets.filter((asset) => assetSet.has(asset.link_target))
    : assets;

  if (!filteredAssets.length) {
    graphAssets.classList.add("placeholder");
    graphAssets.innerHTML = "<p>No assets match the current filters.</p>";
    return;
  }

  graphAssets.classList.remove("placeholder");
  const items = filteredAssets
    .map((asset) => {
      const tenants = Array.isArray(asset.tenants) ? asset.tenants : [];
      const tenantList = tenants.length ? tenants.join(", ") : "—";
      const sources = Array.isArray(asset.sources) ? asset.sources : [];
      const examples = sources
        .slice(0, 3)
        .map((source) => `<code>${source.dik.slice(0, 8)}…</code> (${source.tenant_id})`)
        .join(" ");

      return `
        <div class="asset-item" data-asset-id="${asset.link_target}">
          <h4>${asset.link_target}</h4>
          <div class="meta">
            ${headerMeta("Tenants", tenantList)}
            ${headerMeta("DIKs", asset.dik_count)}
          </div>
          <div><strong>Samples:</strong> ${examples || "—"}</div>
        </div>
      `;
    })
    .join("");

  graphAssets.innerHTML = items;
  highlightAssetItem(highlightedAssetId);
}

function collectAvailableRecipes(networkData) {
  const recipes = new Set();
  (networkData.links || []).forEach((link) => {
    const recipe = toRecipeKey(link.metadata?.recipe);
    if (recipe) {
      recipes.add(recipe);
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
      if (record.link_target === assetId) {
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
    .filter(({ record }) => record.link_target === linkTarget);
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
  let dikCount = 0;
  records.forEach(({ tenantId, record }) => {
    tenants.add(tenantId);
    (record.recipes || []).forEach((recipe) => recipes.add(recipe));
    dikCount += Object.keys(record.dik_map || {}).length;
  });

  assetInfo.classList.remove("placeholder");
  assetInfo.innerHTML = `
    <h3>${nodeLabel(assetId)}</h3>
    <div class="asset-summary-grid">
      <div><strong>Tenants:</strong> ${tenants.size ? Array.from(tenants).join(", ") : "—"}</div>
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
  const anchorMap = jsonBlock(record.edge_targets || {});
  const behaviors = renderBehaviors(record.behaviors || []);
  const recipeLabel = record.recipes && record.recipes.length ? record.recipes.join(", ") : "—";

  return `
    <article class="asset-card">
      <header>
        <h4>${tenantId}</h4>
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
          <h5>Tenant Anchors</h5>
          ${anchorMap}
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
      nodeMap.set(id, copy);
    } else {
      const existing = nodeMap.get(id);
      if (data.type && !existing.type) {
        existing.type = data.type;
      }
      if (data.label && !existing.label) {
        existing.label = data.label;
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

  addNode(assetId, { type: "asset", label: assetId.split('::').slice(-1)[0] });

  const tenantNodes = new Set();

  records.forEach(({ tenantId, record }) => {
    const tenantNodeId = `tenant::${tenantId}`;
    if (!tenantNodes.has(tenantNodeId)) {
      tenantNodes.add(tenantNodeId);
      addNode(tenantNodeId, { type: "tenant", label: tenantId });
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
      });
      if (node && node.type === "dik") {
        node.recipes = node.recipes || [];
        if (!node.recipes.includes(recipe)) {
          node.recipes.push(recipe);
        }
        node.label = `${node.recipes.map((r) => r.toUpperCase()).join(" / ")} DIK`;
      }
      dikIds.push(dikValue);
      addEdge(assetId, dikValue, "ASSET::dik", { recipe, tenant_id: tenantId });
      addEdge(dikValue, tenantNodeId, "TENANT::membership", { tenant_id: tenantId });
    });

    for (let i = 0; i < dikIds.length; i += 1) {
      for (let j = i + 1; j < dikIds.length; j += 1) {
        addEdge(dikIds[i], dikIds[j], "RECORD::cluster", { record_id: recordId, tenant_id: tenantId });
      }
    }
  });

  const nodes = Array.from(nodeMap.values()).map((node) => ({
    ...node,
    recipes: node.recipes || [],
  }));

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

  nodeGroup
    .append("title")
    .text((d) => `${d.type}: ${d.id}`);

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
      nodeMap.set(id, copy);
    } else {
      const existing = nodeMap.get(id);
      if (data.type && !existing.type) {
        existing.type = data.type;
      }
      if (data.label && !existing.label) {
        existing.label = data.label;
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
  addNode(entityId, { type: entityType || "entity", label: labelBase });

  entries.forEach(({ record }) => {
    const recordId = record.record_id || `${tenantId}::${linkTarget}`;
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
      });
      if (node && node.type === "dik") {
        node.recipes = node.recipes || [];
        if (!node.recipes.includes(recipe)) {
          node.recipes.push(recipe);
        }
        node.label = `${node.recipes.map((r) => r.toUpperCase()).join(" / ")} DIK`;
      }
      dikIds.push(dikValue);
      addEdge(entityId, dikValue, "ENTITY::dik", { recipe, record_id: recordId, tenant_id: tenantId });
    });

    for (let i = 0; i < dikIds.length; i += 1) {
      for (let j = i + 1; j < dikIds.length; j += 1) {
        addEdge(dikIds[i], dikIds[j], "RECORD::cluster", { record_id: recordId, tenant_id: tenantId });
      }
    }

    (record.behaviors || []).forEach((behavior, behaviorIndex) => {
      const behaviorId = `behavior::${tenantId}::${linkTarget}::${recordId}::${behaviorIndex}`;
      const label = `${behavior.type} • ${new Date(behavior.timestamp * 1000).toISOString().slice(0, 16)}`;
      addNode(behaviorId, {
        type: "behavior",
        label,
        behavior,
      });
      addEdge(entityId, behaviorId, "ENTITY::behavior", { record_id: recordId, tenant_id: tenantId, ...behavior });
    });
  });

  const nodes = Array.from(nodeMap.values()).map((node) => ({
    ...node,
    recipes: node.recipes || [],
  }));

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

  const entityType = entries[0].entityType || 'entity';
  const graphData = buildTenantPersonGraph(tenantId, entityType, linkTarget, entries);
  container.innerHTML = `
    <div class="tenant-graph-summary"><strong>${entityType}:${linkTarget}</strong> • ${entries.length} record(s) • ${graphData.nodes.length} nodes • ${graphData.links.length} edges</div>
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
    const recipe = toRecipeKey(link.metadata?.recipe);
    if (recipeFilterActive && recipe && !activeRecipes.has(recipe)) {
      continue;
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
      if (!sourceAllowed || !targetAllowed) {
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
    if (
      tenantFilterActive &&
      activeTenants.size &&
      node.type === "dik" &&
      node.tenant_id &&
      !activeTenants.has(node.tenant_id)
    ) {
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

function highlightAssetItem(assetId) {
  highlightedAssetId = assetId;
  const items = graphAssets.querySelectorAll("[data-asset-id]");
  items.forEach((item) => {
    item.classList.toggle("highlighted", item.dataset.assetId === assetId && assetId);
  });
}

function setHighlight(nodeId) {
  highlightedNodeId = nodeId;
  if (summary) {
    renderGraph(summary.graph || { assets: [] }, network);
  }
}

function renderGraphNetwork(filtered = { nodes: [], links: [], filteredOut: false, assetIds: new Set() }) {
  if (!d3Instance) {
    graphCanvas.innerHTML = `
      <div class="placeholder">
        <p>D3 failed to load. Check your network or refresh.</p>
      </div>
    `;
    return;
  }

  const { nodes, links, filteredOut, assetIds } = filtered;

  if (!links.length) {
    const message = filteredOut
      ? "<p>No edges match the selected filters. Enable a recipe to visualize connections.</p>"
      : "<p>Graph edges will appear once ingestions have been processed.</p>";
    graphCanvas.innerHTML = `
      <div class="placeholder">
        ${message}
      </div>
    `;
    highlightAssetItem(null);
    return;
  }

  graphCanvas.innerHTML = "";

  const width = graphCanvas.clientWidth || 900;
  const height = graphCanvas.clientHeight || 600;

  const nodesCopy = nodes.map((node) => ({ ...node }));
  const linksCopy = links.map((link) => ({ ...link }));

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
      const recipe = d.metadata?.recipe;
      if (recipe) {
        return colorForRecipe(recipe);
      }
      return d.type && d.type.startsWith("TENANT::") ? "#1f2933" : colorForRecipe(null);
    })
    .attr("stroke-width", 1.8)
    .attr("stroke-opacity", 0.75)
    .attr("stroke-dasharray", (d) => (toRecipeKey(d.type).startsWith("derived") ? "4 2" : null));

  link.append("title").text((d) => {
    const recipe = d.metadata?.recipe ? ` (${d.metadata.recipe})` : "";
    return `${d.source} → ${d.target}${recipe}`;
  });

  const nodeGroup = container
    .append("g")
    .selectAll("g")
    .data(nodesCopy)
    .join("g")
    .attr("class", (d) => `graph-node ${d.type || "unknown"}`)
    .on("click", (event, datum) => {
      event.stopPropagation();
      setHighlight(datum.id === highlightedNodeId ? null : datum.id);
    });

  nodeGroup
    .append("circle")
    .attr("r", (d) => (d.type === "asset" ? 20 : 13))
    .attr("fill", (d) => {
      if (d.type === "asset") {
        return "#0d9488";
      }
      if (d.type === "link") {
        return "#f97316";
      }
      if (d.type === "tenant") {
        return "#1f6feb";
      }
      if (d.type === "tenant_asset") {
        return "#facc15";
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
      return d.label ? d.label.toString().toUpperCase() : d.id.slice(0, 6);
    });

  nodeGroup
    .append("title")
    .text(
      (d) =>
        `${d.type === "asset" ? "Asset" : d.type === "link" ? "Derived Link" : "DIK"}: ${d.id}\n` +
        (d.asset_label ? `Asset Label: ${d.asset_label}\n` : "") +
        (d.tenant_id ? `Tenant: ${d.tenant_id}\n` : "") +
        (Array.isArray(d.recipes) && d.recipes.length ? `Recipes: ${d.recipes.join(", ")}` : "")
    );

  const simulation = d3Instance
    .forceSimulation(nodesCopy)
    .force(
      "link",
      d3Instance
        .forceLink(linksCopy)
        .id((d) => d.id)
        .distance((d) => (toRecipeKey(d.metadata?.recipe) === "email-phone" ? 140 : 110))
        .strength(0.6)
    )
    .force("charge", d3Instance.forceManyBody().strength(-220))
    .force("center", d3Instance.forceCenter(width / 2, height / 2))
    .force("collision", d3Instance.forceCollide().radius((d) => (d.type === "asset" ? 32 : 20)));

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

  simulation.on("tick", () => {
    link
      .attr("x1", (d) => d.source.x)
      .attr("y1", (d) => d.source.y)
      .attr("x2", (d) => d.target.x)
      .attr("y2", (d) => d.target.y);

    nodeGroup.attr("transform", (d) => `translate(${d.x},${d.y})`);
  });

  const highlightActive = Boolean(highlightedNodeId);
  const connectedNodeIds = new Set();

  if (highlightActive) {
    linksCopy.forEach((edge) => {
      const sourceId = typeof edge.source === "object" ? edge.source.id : edge.source;
      const targetId = typeof edge.target === "object" ? edge.target.id : edge.target;
      if (sourceId === highlightedNodeId || targetId === highlightedNodeId) {
        connectedNodeIds.add(sourceId);
        connectedNodeIds.add(targetId);
      }
    });
  }

  link
    .classed("highlighted", (edge) => {
      if (!highlightActive) {
        return false;
      }
      const sourceId = typeof edge.source === "object" ? edge.source.id : edge.source;
      const targetId = typeof edge.target === "object" ? edge.target.id : edge.target;
      return sourceId === highlightedNodeId || targetId === highlightedNodeId;
    })
    .classed("dimmed", (edge) => {
      if (!highlightActive) {
        return false;
      }
      const sourceId = typeof edge.source === "object" ? edge.source.id : edge.source;
      const targetId = typeof edge.target === "object" ? edge.target.id : edge.target;
      return sourceId !== highlightedNodeId && targetId !== highlightedNodeId;
    });

  nodeGroup
    .classed("highlighted", (node) => highlightActive && node.id === highlightedNodeId)
    .classed("dimmed", (node) => highlightActive && !connectedNodeIds.has(node.id) && node.id !== highlightedNodeId);

  let assetToHighlight = null;
  if (highlightActive) {
    const highlightedNode = nodesCopy.find((node) => node.id === highlightedNodeId);
    if (highlightedNode?.type === "asset") {
      assetToHighlight = highlightedNode.id;
    } else {
      const edge = linksCopy.find((link) => {
        const sourceId = typeof link.source === "object" ? link.source.id : link.source;
        const targetId = typeof link.target === "object" ? link.target.id : link.target;
        return sourceId === highlightedNodeId || targetId === highlightedNodeId;
      });
      if (edge) {
        const sourceId = typeof edge.source === "object" ? edge.source.id : edge.source;
        const targetId = typeof edge.target === "object" ? edge.target.id : edge.target;
        assetToHighlight = sourceId === highlightedNodeId ? targetId : sourceId;
      }
    }
  }

  highlightAssetItem(assetToHighlight);
}

function renderGraph(graphSummary = { edge_count: 0, assets: [] }, networkData) {
  const filtered = filterNetworkData(networkData);
  renderGraphAssets(graphSummary.assets || [], filtered.assetIds);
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
    highlightedAssetId = null;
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
    graphAssets.classList.add("placeholder");
    graphAssets.innerHTML = "<p>No assets yet.</p>";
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

  graphAssets.addEventListener("click", (event) => {
    const item = event.target.closest("[data-asset-id]");
    if (!item) {
      return;
    }
    event.preventDefault();
    const assetId = item.dataset.assetId;
    setHighlight(assetId === highlightedNodeId ? null : assetId);
  });

  handleRefresh().catch((error) => {
    console.error(error);
    setStatus("Unable to load summary. Try populating demo data.", "error");
  });
}

initialise();
