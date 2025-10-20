# Project: Syntin Dynamic Identification Key (DIK) and Cross-Tenant Graph System

**Version:** 1.0  
**Date:** 2025-10-21  
**Author:** JM / Syntin Data Engineering  
**Status:** Draft for Implementation

---

## 1. Purpose

Implement a modular, privacy-preserving identity and behavior linking system for Syntin that:

1. Creates deterministic, irreversible **Dynamic Identification Keys (DIKs)** for local tenants.  
2. Supports **cross-tenant linking domains** through shared HMAC keys.  
3. Stores a **de-identified graph** of entities, relationships, and behaviors.  
4. Maintains **provenance and auditability** for every DIK and mapping.  
5. Enables **modular extension** (normalization, key generation, graph building, linking, rotation, audit).

---

## 2. Core Concepts

| Term | Meaning |
|------|--------|
| **Tenant** | An organization providing source data. Each has its own secret HMAC key `K_tenant`. |
| **Linking Domain** | A controlled context (e.g., `retail_finance_v1`) where multiple tenants share a common linking key `K_link`. |
| **DIK** | 128-bit deterministic, irreversible HMAC hash that identifies an *entity × relationship* within a tenant or linking domain. |
| **Recipe** | The identifier combination used to compute a DIK (`email_phone`, `email`, `phone`, `ssn`, etc.). |
| **Provenance** | Metadata describing how a DIK was generated (recipe, key version, normalization version, timestamps). |
| **Link Anchor** | A node in the graph keyed by a `link_dik` under a linking domain, connecting identical assets across tenants. |

---

## 3. System Overview

```
┌──────────────┐
│ Tenant A DB  │  ── normalize + HMAC(K_A) → local DIKs ─┐
└──────────────┘                                          │
                                                          ▼
┌──────────────┐  ── normalize + HMAC(K_B) → local DIKs ─┐│
│ Tenant B DB  │                                          ││
└──────────────┘                                          ││
                                                          ▼▼
        ┌────────────────────────────────────────┐
        │ Syntin Core                             │
        │ ├─ Ingest API / Kafka Streams           │
        │ ├─ DIKStore (opaque DIKs + attrs)       │
        │ ├─ LinkDomainManager                    │
        │ ├─ GraphBuilder                         │
        │ ├─ RotationManager                      │
        │ └─ AuditService                         │
        └────────────────────────────────────────┘
```

---

## 4. Architecture Modules

Each module maps to a code package or class cluster.

### 4.1 `Normalizer`

**Responsibility:** Deterministically canonicalize identifiers. Those should just call API services within the syntin ecosystem. I have full-name normalizer, phone normalizer, address normalizer. As long as I have the interface to talk to those, we're good.

**Classes:**

- `Normalizer`: orchestrator  
- `EmailNormalizer`  
- `PhoneNormalizer`  
- `NameNormalizer`  
- `SSNNormalizer`  
- `AddressNormalizer` *(future)*

**Key methods:**

```python
normalize_email(raw: str) -> str
normalize_phone(raw: str) -> str
normalize_name(raw: str) -> str
normalize_ssn(raw: str) -> str
normalize_record(record: dict) -> dict
```

---

### 4.2 `KeyManager`

**Responsibility:** Interface to tenant or linking-domain KMS keys.  

**Classes:**

- `TenantKey` (tenant_id, kms_arn, version)  
- `LinkDomainKey` (domain_id, kms_arn, version)  
- `KeyManager`: retrieves key material securely (mock KMS in local dev).

**Key methods:**

```python
get_key(tenant_id: str, version: int) -> bytes
get_link_key(domain_id: str, version: int) -> bytes
rotate_key(scope: str, scope_id: str) -> None
```

---

### 4.3 `DIKGenerator`

**Responsibility:** Compute deterministic 128-bit DIKs using HMAC.  

**Classes:**

- `KeyRecipe` (name, fields)  
- `DIKGenerator` (uses KeyManager + Normalizer)

**Methods:**

```python
make_dik(entity_type: str, payload: dict, recipe: KeyRecipe, key: bytes) -> str
generate_all(entity_type: str, payload: dict, key: bytes) -> Dict[str,str]
```

**Behavior:**

- Uses canonical tuple: `"sdi:v{schema_v}|{tenant_id}|{entity_type}|{joined_values}"`.  
- Returns hex-encoded 128-bit key.  
- Logs provenance: recipe, key_version, normalizer_version.

---

### 4.4 `LocalDIKProcessor`

**Responsibility:** For each tenant record, normalize, generate DIKs, and emit events.  

**Classes:**

- `LocalDIKProcessor`  
- `LocalEvent` (tenant_id, entity_type, dik, recipe, key_version, attrs)

**Pipelines:**

- Input: normalized stream or batch file.  
- Output: Kafka topic `org-{tenant_id}.normalized`. or any other sink, right now we can assume console or a stream class as well to reduce the amount of infrastructure

---

### 4.5 `LinkDomainManager`

**Responsibility:** Manage linking domains and cross-tenant DIK mapping.  

**Classes:**

- `LinkDomain` (domain_id, kms_key_arn, participants, key_version)  
- `LinkMapping` (domain_id, tenant_id, local_dik, link_dik, recipe, key_version, observed_at)  
- `LinkDomainManager`

**Methods:**

```python
register_domain(domain_id: str, kms_key_arn: str) -> LinkDomain
compute_link_dik(domain_id: str, payload: dict, recipe: KeyRecipe) -> str
emit_mapping(domain_id: str, tenant_id: str, local_dik: str, link_dik: str, recipe: str)
```

**Storage:** Tables `link_domains`, `link_mappings` as defined in §6.

---

### 4.6 `GraphBuilder`

**Responsibility:** Materialize the de-identified graph.  

**Classes:**

- `EntityNode` (tenant_id, dik, entity_type)  
- `LinkAnchor` (domain_id, link_dik)  
- `Edge` (source, target, label, props)  
- `GraphBuilder`

**Methods:**

```python
add_entity_node(tenant_id, dik, entity_type, attrs)
add_attribute_edge(entity_dik, key, value, observed_at, domain_id, recipe)
add_same_as_edge(local_dik, link_dik, domain_id, recipe)
densify_graph()  # optional hyperedge construction
```

**Graph store options:** Neo4j / TigerGraph / Postgres adjacency tables.

---

### 4.7 `RotationManager`

**Responsibility:** Manage key version rotation for tenants and link domains. Not required for V1.

**Classes:**

- `RotationManager`
- `RotationPlan` (scope, old_version, new_version, cutoff_time)

**Methods:**

```python
dual_write(scope, scope_id, payload)
mark_cutover(scope, scope_id)
rekey_entities(scope, scope_id, old_v, new_v)
```

---

### 4.8 `AuditService`

**Responsibility:** Immutable logging and verification. Not required for V1.

**Schema:** append-only `audit_log(id, timestamp, actor, action, scope, hash_chain_prev, signature)`.  

**Helpers:** generate SHA-256 chain for tamper detection.

---

## 5. Data Flow (per record)

1. **Tenant Ingestion**  
   1. Tenant app reads PII record.  
   2. Normalize identifiers.  
   3. Compute DIKs via `DIKGenerator(HMAC(K_tenant, …))`.  
   4. Emit `LocalEvent(tenant_id, dik, recipe, attrs)` to Syntin.

2. **Syntin Ingest Service**  
   - Consumes events, upserts `entities` + `attributes`.

3. **Cross-Tenant Linking (optional)**  
   1. Each tenant (or enclave) recomputes link DIKs using `K_link`.  
   2. Emits `LinkMapping` records.  
   3. Syntin ingests and builds `LinkAnchor` nodes and `SAME_AS` edges.

4. **Graph Materialization**  
   - `GraphBuilder` merges nodes and edges into property graph.  
   - Optional densification to hyperedges.

5. **Rotation / Expiry**  
   - `RotationManager` updates keys and re-computes DIKs as per plan.

---

## 6. Storage Schemas (RDBMS form)

### 6.1 `entities`

| Column | Type | Notes |
|--------|------|-------|
| tenant_id | text | tenant owning this DIK |
| entity_type | text | 'person','device',... |
| dik | char(32) | 128-bit hex |
| recipe | text | identifier combo used |
| key_version | int | HMAC key version |
| first_seen | timestamptz |  |
| last_seen | timestamptz |  |
| **PRIMARY KEY** | (tenant_id, dik) |  |

### 6.2 `attributes`

| Column | Type | Notes |
|--------|------|-------|
| tenant_id | text |  |
| dik | char(32) |  |
| key | text | attribute name |
| value | jsonb | de-identified value |
| domain_id | text | optional linking domain |
| recipe | text | provenance |
| observed_at | timestamptz |  |

### 6.3 `link_domains`

| Column | Type | Notes |
|--------|------|-------|
| domain_id | text PK | e.g., 'retail_finance_v1' |
| kms_key_arn | text | location of `K_link` |
| key_version | int |  |
| created_at | timestamptz |  |

### 6.4 `link_mappings`

| Column | Type | Notes |
|--------|------|-------|
| domain_id | text | FK to link_domains |
| tenant_id | text |  |
| entity_type | text |  |
| recipe | text |  |
| local_dik | char(32) | computed with tenant key |
| link_dik | char(32) | computed with domain key |
| key_version | int |  |
| observed_at | timestamptz |  |
| **PRIMARY KEY** | (domain_id, tenant_id, recipe, local_dik) |  |

---

## 7. Class Dependency Graph

```
Normalizer ─┐
             ├──> DIKGenerator ─┐
KeyManager ──┘                  │
                                ├──> LocalDIKProcessor ──> KafkaProducer
                                │
LinkDomainManager ──────────────┘
      │
      ├──> GraphBuilder (for link mappings)
      └──> RotationManager
```

---

## 8. API Surface

### REST / gRPC endpoints (Syntin Core)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/v1/ingest` | ingest normalized record + local DIKs |
| `POST` | `/api/v1/link-mapping` | register local→link DIK mapping |
| `GET` | `/api/v1/entity/{dik}` | fetch entity attributes (de-identified) |
| `GET` | `/api/v1/graph/{domain_id}/neighbors/{dik}` | traverse SAME_AS edges |
| `POST` | `/api/v1/rotate` | trigger key rotation plan |
| `GET` | `/api/v1/audit/{tenant_id}` | retrieve audit trail |

---

## 9. Modularity / Extensibility Notes

- Each module is a **stand-alone service** with its own tests and interface contracts.  
- Use dependency injection so `KeyManager` can be replaced with cloud-specific KMS adapters.  
- `DIKGenerator` should expose a pure function for deterministic tests.  
- `GraphBuilder` should abstract over storage backend (Neo4j, TigerGraph, Postgres adjacency).  
- Rotation and audit subsystems run independently of ingestion.

---

## 10. Acceptance Criteria

| Feature | Criteria |
|--------|---------|
| DIK generation | Deterministic 128-bit HMAC output; reproducible given same inputs and key. |
| Tenant isolation | DIKs from different tenants using different keys must never match. |
| Cross-tenant linking | DIKs computed under shared domain key match across tenants. |
| Provenance | Every DIK and mapping has recipe, key_version, observed_at metadata. |
| Graph integrity | SAME_AS edges correctly connect local_diks to link_diks. |
| Privacy | No raw identifiers or HMAC secrets stored in Syntin. |
| Modularity | Each class has single responsibility and isolated unit tests. |

---

## 11. Future Extensions

- Bloom-filter PPRL encodings for identifiers too sensitive for direct HMAC.  
- Fuzzy-matching service (post-hash similarity layer).  
- GNN-based behavior inference module consuming the graph.  
- Real-time policy enforcement on attribute ingestion.

---

## 12. Deliverables

- `syntin-dik/` package with modules defined above.  
- Unit + integration tests for deterministic hashing and linking.  
- SQL migrations for tables (§6).  
- Example notebooks demonstrating:  
  - Local DIK generation  
  - Cross-tenant link mapping  
  - Graph traversal of SAME_AS edges

---

*End of PRD*
