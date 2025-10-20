const tenantsView = document.getElementById("tenants-view");
const graphCanvas = document.getElementById("graph-canvas");
const graphAssets = document.getElementById("graph-assets");
const graphView = document.getElementById("graph-view");
const auditView = document.getElementById("audit-view");
const statusBanner = document.getElementById("status-banner");
const legendRecipes = document.getElementById("legend-recipes");
const recipeFilters = document.getElementById("recipe-filters");
const tenantFilters = document.getElementById("tenant-filters");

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
let highlightedNodeId = null;
let highlightedAssetId = null;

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
              </tr>
            </thead>
            <tbody>${records}</tbody>
          </table>
        </div>
      </article>
    `;
  });

  tenantsView.innerHTML = fragments.join("");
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
    .attr("stroke", (d) => colorForRecipe(d.metadata?.recipe))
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
