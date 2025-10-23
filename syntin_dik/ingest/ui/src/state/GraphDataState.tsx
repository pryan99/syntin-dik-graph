import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
} from "react";
import { fetchSummary } from "@api/report";
import { fetchNetwork } from "@api/graph";
import { fetchNetworkAfterPopulate, resetDemo as resetDemoApi } from "@api/demo";
import type { NetworkGraph, NetworkLink, NetworkNode, SummaryResponse } from "@types/api";
import { toRecipeKey } from "@utils/format";

const TENANT_PALETTE = [
  "#1f6feb",
  "#0ea5e9",
  "#6366f1",
  "#8b5cf6",
  "#ec4899",
  "#f97316",
  "#22d3ee",
  "#14b8a6",
  "#34d399",
  "#f59e0b",
  "#a855f7",
  "#ef4444",
];

const tenantColorForIndex = (index: number): string => {
  if (index < TENANT_PALETTE.length) {
    return TENANT_PALETTE[index];
  }
  const hue = (index * 47) % 360;
  return `hsl(${hue}, 70%, 52%)`;
};

export type FilteredGraph = {
  nodes: NetworkNode[];
  links: NetworkLink[];
  filteredOut: boolean;
  assetIds: string[];
};

type GraphState = {
  summary: SummaryResponse | null;
  network: NetworkGraph | null;
  isLoading: boolean;
  error: string | null;
  availableRecipes: string[];
  activeRecipes: string[];
  availableTenants: string[];
  activeTenants: string[];
  showAnchors: boolean;
  selectedAssetId: string | null;
  highlightedNodeId: string | null;
  tenantColors: Record<string, string>;
};

type ApplyDataPayload = {
  summary: SummaryResponse | null;
  network: NetworkGraph | null;
  availableRecipes: string[];
  activeRecipes: string[];
  availableTenants: string[];
  activeTenants: string[];
  tenantColors: Record<string, string>;
};

type GraphAction =
  | { type: "setLoading"; value: boolean }
  | { type: "setError"; value: string | null }
  | { type: "applyData"; payload: ApplyDataPayload }
  | { type: "setActiveRecipes"; active: string[] }
  | { type: "setActiveTenants"; active: string[] }
  | { type: "setShowAnchors"; value: boolean }
  | { type: "setSelectedAsset"; value: string | null }
  | { type: "setHighlightedNode"; value: string | null };

const initialState: GraphState = {
  summary: null,
  network: null,
  isLoading: false,
  error: null,
  availableRecipes: [],
  activeRecipes: [],
  availableTenants: [],
  activeTenants: [],
  showAnchors: true,
  selectedAssetId: null,
  highlightedNodeId: null,
  tenantColors: {},
};

const graphReducer = (state: GraphState, action: GraphAction): GraphState => {
  switch (action.type) {
    case "setLoading":
      return { ...state, isLoading: action.value };
    case "setError":
      return { ...state, error: action.value };
    case "applyData":
      return {
        ...state,
        summary: action.payload.summary,
        network: action.payload.network,
        availableRecipes: action.payload.availableRecipes,
        activeRecipes: action.payload.activeRecipes,
        availableTenants: action.payload.availableTenants,
        activeTenants: action.payload.activeTenants,
        tenantColors: action.payload.tenantColors,
      };
    case "setActiveRecipes":
      return { ...state, activeRecipes: action.active };
    case "setActiveTenants":
      return { ...state, activeTenants: action.active };
    case "setShowAnchors":
      return { ...state, showAnchors: action.value };
    case "setSelectedAsset":
      return { ...state, selectedAssetId: action.value };
    case "setHighlightedNode":
      return { ...state, highlightedNodeId: action.value };
    default:
      return state;
  }
};

const deriveAvailableRecipes = (network: NetworkGraph | null): string[] => {
  if (!network) {
    return [];
  }
  const recipes = new Set<string>();
  (network.links || []).forEach((link) => {
    const metadata = link.metadata || {};
    const recipe = toRecipeKey(metadata.recipe as string | undefined);
    if (recipe) {
      recipes.add(recipe);
    }
    if (Array.isArray(metadata.recipes)) {
      metadata.recipes
        .map((value) => toRecipeKey(value))
        .filter(Boolean)
        .forEach((value) => recipes.add(value));
    }
  });
  return Array.from(recipes).sort();
};

const deriveAvailableTenants = (summary: SummaryResponse | null): string[] => {
  if (!summary) {
    return [];
  }
  const tenants = new Set<string>();
  (summary.tenants || []).forEach((tenant) => {
    if (tenant.tenant_id) {
      tenants.add(tenant.tenant_id);
    }
  });
  (summary.graph?.assets || []).forEach((asset) => {
    (asset.tenants || []).forEach((tenantId) => {
      if (tenantId) {
        tenants.add(tenantId);
      }
    });
  });
  return Array.from(tenants).sort();
};

const assignTenantColors = (tenants: string[]): Record<string, string> => {
  const colors: Record<string, string> = {};
  tenants.forEach((tenantId, index) => {
    colors[tenantId] = tenantColorForIndex(index);
  });
  return colors;
};

const filterNetwork = (
  network: NetworkGraph | null,
  activeRecipes: string[],
  availableRecipes: string[],
  activeTenants: string[],
  availableTenants: string[],
  tenantColors: Record<string, string>,
  showAnchors: boolean,
): FilteredGraph => {
  if (!network) {
    return { nodes: [], links: [], filteredOut: false, assetIds: [] };
  }

  const recipeFilterActive = availableRecipes.length > 0;
  const tenantFilterActive = availableTenants.length > 0;

  if (recipeFilterActive && activeRecipes.length === 0) {
    return { nodes: [], links: [], filteredOut: true, assetIds: [] };
  }
  if (tenantFilterActive && activeTenants.length === 0) {
    return { nodes: [], links: [], filteredOut: true, assetIds: [] };
  }

  const nodesById = new Map<string, NetworkNode>(
    (network.nodes || []).map((node) => [node.id, node]),
  );
  const recipeSet = new Set(activeRecipes.map((recipe) => recipe.toLowerCase()));
  const tenantSet = new Set(activeTenants);
  const filteredLinks: NetworkLink[] = [];

  for (const link of network.links || []) {
    const metadata = link.metadata || {};
    const edgeRecipes: string[] = [];
    const metadataRecipe = toRecipeKey(metadata.recipe as string | undefined);
    if (metadataRecipe) {
      edgeRecipes.push(metadataRecipe);
    }
    if (Array.isArray(metadata.recipes)) {
      metadata.recipes
        .map((value) => toRecipeKey(value))
        .filter(Boolean)
        .forEach((value) => edgeRecipes.push(value));
    }
    if (recipeFilterActive) {
      if (!edgeRecipes.length) {
        continue;
      }
      const matchesRecipe = edgeRecipes.some((recipe) => recipeSet.has(recipe));
      if (!matchesRecipe) {
        continue;
      }
    }

    const sourceId = typeof link.source === "object" ? link.source.id : link.source;
    const targetId = typeof link.target === "object" ? link.target.id : link.target;
    if (!sourceId || !targetId) {
      continue;
    }
    const sourceNode = nodesById.get(sourceId);
    const targetNode = nodesById.get(targetId);
    if (!sourceNode || !targetNode) {
      continue;
    }
    if (!showAnchors && (sourceNode.type === "asset" || targetNode.type === "asset")) {
      continue;
    }
    if (tenantFilterActive && tenantSet.size) {
      const sourceAllowed = !sourceNode.tenant_id || tenantSet.has(sourceNode.tenant_id);
      const targetAllowed = !targetNode.tenant_id || tenantSet.has(targetNode.tenant_id);
      if (!sourceAllowed && !targetAllowed) {
        continue;
      }
    }
    filteredLinks.push({
      ...link,
      source: sourceId,
      target: targetId,
    });
  }

  const nodeIds = new Set<string>();
  filteredLinks.forEach((link) => {
    nodeIds.add(link.source as string);
    nodeIds.add(link.target as string);
  });

  const filteredNodes: NetworkNode[] = [];
  const assetIds: string[] = [];
  nodeIds.forEach((nodeId) => {
    const node = nodesById.get(nodeId);
    if (!node) {
      return;
    }
    if (!showAnchors && node.type === "asset") {
      return;
    }
    const decorated: NetworkNode & { color?: string } = { ...node };
    if (node.type === "person") {
      const tenantColor = node.tenant_id ? tenantColors[node.tenant_id] : undefined;
      const fallbackColor = !tenantColor && Array.isArray(node.tenants) && node.tenants.length
        ? tenantColors[node.tenants[0]]
        : undefined;
      if (tenantColor || fallbackColor) {
        decorated.color = tenantColor || fallbackColor;
      }
    }
    filteredNodes.push(decorated);
    if (node.type === "asset") {
      assetIds.push(node.id);
    }
  });

  const filteredOut = filteredLinks.length === 0 && (recipeFilterActive || tenantFilterActive);

  return {
    nodes: filteredNodes,
    links: filteredLinks,
    filteredOut,
    assetIds,
  };
};

type GraphDataContextValue = GraphState & {
  filteredGraph: FilteredGraph;
  refresh: () => Promise<void>;
  populateDemo: () => Promise<number>;
  resetDemo: () => Promise<void>;
  setActiveRecipes: (recipes: string[]) => void;
  setActiveTenants: (tenants: string[]) => void;
  setShowAnchors: (value: boolean) => void;
  setSelectedAsset: (assetId: string | null) => void;
  setHighlightedNode: (nodeId: string | null) => void;
};

const GraphDataContext = createContext<GraphDataContextValue | undefined>(undefined);

export const GraphDataProvider = ({ children }: { children: ReactNode }) => {
  const [state, dispatch] = useReducer(graphReducer, initialState);

  const filteredGraph = useMemo(
    () =>
      filterNetwork(
        state.network,
        state.activeRecipes,
        state.availableRecipes,
        state.activeTenants,
        state.availableTenants,
        state.tenantColors,
        state.showAnchors,
      ),
    [
      state.network,
      state.activeRecipes,
      state.availableRecipes,
      state.activeTenants,
      state.availableTenants,
      state.tenantColors,
      state.showAnchors,
    ],
  );

  useEffect(() => {
    if (!state.selectedAssetId) {
      return;
    }
    if (!filteredGraph.assetIds.includes(state.selectedAssetId)) {
      dispatch({ type: "setSelectedAsset", value: null });
    }
  }, [filteredGraph.assetIds, state.selectedAssetId]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      dispatch({ type: "setLoading", value: true });
      try {
        const [summary, network] = await Promise.all([fetchSummary(), fetchNetwork()]);
        if (cancelled) {
          return;
        }
        const availableRecipes = deriveAvailableRecipes(network);
        const availableTenants = deriveAvailableTenants(summary);
        const tenantColors = assignTenantColors(availableTenants);
        dispatch({
          type: "applyData",
          payload: {
            summary,
            network,
            availableRecipes,
            activeRecipes: availableRecipes,
            availableTenants,
            activeTenants: availableTenants,
            tenantColors,
          },
        });
        dispatch({ type: "setError", value: null });
      } catch (error) {
        if (cancelled) {
          return;
        }
        const message = error instanceof Error ? error.message : "Failed to load summary.";
        dispatch({ type: "setError", value: message });
      } finally {
        if (!cancelled) {
          dispatch({ type: "setLoading", value: false });
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(async () => {
    dispatch({ type: "setLoading", value: true });
    try {
      const [summary, network] = await Promise.all([fetchSummary(), fetchNetwork()]);
      const availableRecipes = deriveAvailableRecipes(network);
      const availableTenants = deriveAvailableTenants(summary);
      const tenantColors = assignTenantColors(availableTenants);
      const activeRecipes = state.activeRecipes.filter((value) => availableRecipes.includes(value));
      const activeTenants = state.activeTenants.filter((value) => availableTenants.includes(value));
      dispatch({
        type: "applyData",
        payload: {
          summary,
          network,
          availableRecipes,
          activeRecipes: activeRecipes.length ? activeRecipes : availableRecipes,
          availableTenants,
          activeTenants: activeTenants.length ? activeTenants : availableTenants,
          tenantColors,
        },
      });
      dispatch({ type: "setError", value: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to refresh summary.";
      dispatch({ type: "setError", value: message });
      throw error instanceof Error ? error : new Error(message);
    } finally {
      dispatch({ type: "setLoading", value: false });
    }
  }, [state.activeRecipes, state.activeTenants]);

  const populateDemo = useCallback(async () => {
    dispatch({ type: "setLoading", value: true });
    try {
      const seed = Math.floor(Math.random() * 100000);
      const { summary, network } = await fetchNetworkAfterPopulate(seed);
      const availableRecipes = deriveAvailableRecipes(network);
      const availableTenants = deriveAvailableTenants(summary);
      const tenantColors = assignTenantColors(availableTenants);
      dispatch({
        type: "applyData",
        payload: {
          summary,
          network,
          availableRecipes,
          activeRecipes: availableRecipes,
          availableTenants,
          activeTenants: availableTenants,
          tenantColors,
        },
      });
      dispatch({ type: "setSelectedAsset", value: null });
      dispatch({ type: "setHighlightedNode", value: null });
      dispatch({ type: "setError", value: null });
      return seed;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to populate demo data.";
      dispatch({ type: "setError", value: message });
      throw error instanceof Error ? error : new Error(message);
    } finally {
      dispatch({ type: "setLoading", value: false });
    }
  }, []);

  const resetDemo = useCallback(async () => {
    dispatch({ type: "setLoading", value: true });
    try {
      await resetDemoApi();
      dispatch({
        type: "applyData",
        payload: {
          summary: null,
          network: null,
          availableRecipes: [],
          activeRecipes: [],
          availableTenants: [],
          activeTenants: [],
          tenantColors: {},
        },
      });
      dispatch({ type: "setSelectedAsset", value: null });
      dispatch({ type: "setHighlightedNode", value: null });
      dispatch({ type: "setError", value: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to reset state.";
      dispatch({ type: "setError", value: message });
      throw error instanceof Error ? error : new Error(message);
    } finally {
      dispatch({ type: "setLoading", value: false });
    }
  }, []);

  const setActiveRecipes = useCallback((recipes: string[]) => {
    const filtered = recipes.filter((value) => state.availableRecipes.includes(value));
    dispatch({ type: "setActiveRecipes", active: filtered });
  }, [state.availableRecipes]);

  const setActiveTenants = useCallback((tenants: string[]) => {
    const filtered = tenants.filter((value) => state.availableTenants.includes(value));
    dispatch({ type: "setActiveTenants", active: filtered });
  }, [state.availableTenants]);

  const setShowAnchors = useCallback((value: boolean) => {
    dispatch({ type: "setShowAnchors", value });
  }, []);

  const setSelectedAsset = useCallback((assetId: string | null) => {
    dispatch({ type: "setSelectedAsset", value: assetId });
  }, []);

  const setHighlightedNode = useCallback((nodeId: string | null) => {
    dispatch({ type: "setHighlightedNode", value: nodeId });
  }, []);

  const value = useMemo<GraphDataContextValue>(
    () => ({
      ...state,
      filteredGraph,
      refresh,
      populateDemo,
      resetDemo,
      setActiveRecipes,
      setActiveTenants,
      setShowAnchors,
      setSelectedAsset,
      setHighlightedNode,
    }),
    [
      state,
      filteredGraph,
      refresh,
      populateDemo,
      resetDemo,
      setActiveRecipes,
      setActiveTenants,
      setShowAnchors,
      setSelectedAsset,
      setHighlightedNode,
    ],
  );

  return <GraphDataContext.Provider value={value}>{children}</GraphDataContext.Provider>;
};

export const useGraphData = (): GraphDataContextValue => {
  const context = useContext(GraphDataContext);
  if (!context) {
    throw new Error("useGraphData must be used within a GraphDataProvider");
  }
  return context;
};
