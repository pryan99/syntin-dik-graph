export type BehaviorEvent = {
  type: string;
  detail?: string;
  timestamp?: number;
};

export type TenantRecord = {
  asset_label?: string | null;
  link_target?: string | null;
  entity_type?: string | null;
  record_id?: string;
  recipes?: string[];
  raw_payload?: Record<string, unknown>;
  normalized_payload?: Record<string, unknown>;
  dik_map?: Record<string, string>;
  edge_targets?: Record<string, string>;
  behaviors?: BehaviorEvent[];
};

export type TenantSummary = {
  tenant_id: string;
  entity_type?: string | null;
  records: TenantRecord[];
};

export type GraphEdge = {
  source: string;
  target: string;
  edge_type: string;
  metadata?: Record<string, unknown>;
};

export type AssetSource = {
  dik?: string;
  tenant_id?: string;
  asset_label?: string | null;
  entity_type?: string | null;
  recipe?: string | null;
};

export type GraphAsset = {
  link_target: string;
  edge_type: string;
  tenants: string[];
  dik_count: number;
  sources: AssetSource[];
};

export type SummaryGraph = {
  edge_count: number;
  edges: GraphEdge[];
  assets: GraphAsset[];
};

export type AuditRecord = {
  subject: string;
  action: string;
  metadata: Record<string, unknown>;
};

export type AuditSummary = {
  event_count: number;
  records: AuditRecord[];
};

export type SummaryResponse = {
  tenants: TenantSummary[];
  graph: SummaryGraph;
  audit: AuditSummary;
};

export type NetworkNodeType = "asset" | "person" | "behavior";

export type NetworkNode = {
  id: string;
  label?: string;
  type: NetworkNodeType;
  tenant_id?: string;
  tenants?: string[];
  entity_type?: string | null;
  asset_ids?: string[] | null;
  recipes?: string[];
  behavior_count?: number;
  behaviors?: BehaviorEvent[];
  color?: string;
  dik_entries?: { recipe: string; value: string }[];
  dik_count?: number;
  behavior_types?: string[];
  record_ids?: string[];
  record_count?: number;
  attribute_values?: Record<string, string[]>;
  [key: string]: unknown;
};

export type NetworkLink = {
  source: string;
  target: string;
  type?: string;
  recipe?: string | null;
  link_type?: string | null;
  metadata?: Record<string, unknown>;
};

export type NetworkGraph = {
  nodes: NetworkNode[];
  links: NetworkLink[];
};

export type ApiError = {
  status: number;
  detail: string;
};
