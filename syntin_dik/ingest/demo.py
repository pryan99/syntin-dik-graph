"""Demo dataset generation and summarisation utilities."""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Callable, Dict, Iterable, List, Mapping, Sequence

from syntin_dik.dik import KeyRecipe
from syntin_dik.ingest import DIKIngestionService, IngestionResult
from syntin_dik.keys import KeyDescriptor, KeyManager

# Default recipes include single-attribute and multi-attribute combinations to
# encourage cross-tenant linking through partial overlaps.
DEFAULT_RECIPES: tuple[KeyRecipe, ...] = (
    KeyRecipe(name="email", fields=("email",)),
    KeyRecipe(name="phone", fields=("phone",)),
    KeyRecipe(name="name", fields=("name",)),
    KeyRecipe(name="name-email", fields=("name", "email")),
    KeyRecipe(name="email-phone", fields=("email", "phone")),
    KeyRecipe(name="name-phone", fields=("name", "phone")),
    KeyRecipe(name="name-email-phone", fields=("name", "email", "phone")),
)


@dataclass(frozen=True)
class DemoRecord:
    """Single payload to ingest for a tenant."""

    asset_label: str
    payload: Mapping[str, str]
    link_target: str
    recipes: Sequence[KeyRecipe] | None = None
    behaviors: Sequence[Mapping[str, str]] = ()
    tenant_anchors: Mapping[str, str] = field(default_factory=dict)
    entity_type: str | None = None


@dataclass(frozen=True)
class TenantDataset:
    """Dataset scoped to a tenant."""

    tenant_id: str
    entity_type: str
    key_material: bytes
    records: Sequence[DemoRecord]


@dataclass(frozen=True)
class TenantConfig:
    """Configuration backing each tenant's synthetic dataset."""

    tenant_id: str
    entity_type: str
    key_material: bytes
    email_domain: str
    alias_prefix: str


# Tenant scaffolding used for demo data generation.
TENANT_CONFIGS: tuple[TenantConfig, ...] = (
    TenantConfig("tenant_a", "person", b"tenant-a-secret", "tenanta.io", "Atlas"),
    TenantConfig("tenant_b", "person", b"tenant-b-secret", "tenantb.io", "Beacon"),
    TenantConfig("tenant_c", "person", b"tenant-c-secret", "tenantc.co", "Cipher"),
    TenantConfig("tenant_d", "person", b"tenant-d-secret", "tenantd.co", "Delta"),
    TenantConfig("tenant_e", "person", b"tenant-e-secret", "tenante.co", "Echo"),
)


@dataclass(frozen=True)
class DemoIdentity:
    """Canonical identity that may appear in one or more tenants."""

    slug: str
    asset_label: str
    email_local: str
    phone_digits: str
    name: str
    aliases: Sequence[str]
    shared_domain: str | None = None


# Canonical identities that model specific cross-tenant scenarios.
PUBLIC_EMAIL_DOMAINS = (
    "gmail.com",
    "outlook.com",
    "hotmail.com",
    "yahoo.com",
    "proton.me",
)


BASE_IDENTITIES: tuple[DemoIdentity, ...] = (
    DemoIdentity(
        slug="shadow-fox",
        asset_label="Shadow Fox",
        email_local="morgan.rivers",
        phone_digits="5553104444",
        name="Morgan Rivers",
        aliases=("Shadow Fox", "Agent Rivers", "MR-445"),
        shared_domain="gmail.com",
    ),
    DemoIdentity(
        slug="silver-harbor",
        asset_label="Silver Harbor",
        email_local="amelia.vega",
        phone_digits="5557771000",
        name="Amelia Vega",
        aliases=("Silver Harbor", "Agent Vega", "AV-710"),
        shared_domain="hotmail.com",
    ),
    DemoIdentity(
        slug="ember-lark",
        asset_label="Ember Lark",
        email_local="riley.chen",
        phone_digits="5552048899",
        name="Riley Chen",
        aliases=("Ember Lark", "RC-204", "Agent Ember"),
        shared_domain="gmail.com",
    ),
    DemoIdentity(
        slug="midnight-harbor",
        asset_label="Midnight Harbor",
        email_local="sam.patel",
        phone_digits="5559003322",
        name="Sam Patel",
        aliases=("Midnight Harbor", "Agent Patel", "SP-903"),
        shared_domain="outlook.com",
    ),
    DemoIdentity(
        slug="aurora-vale",
        asset_label="Aurora Vale",
        email_local="nina.hart",
        phone_digits="5551207788",
        name="Nina Hart",
        aliases=("Aurora Vale", "NH-127", "Agent Vale"),
        shared_domain="yahoo.com",
    ),
    DemoIdentity(
        slug="harbor-light",
        asset_label="Harbor Light",
        email_local="casey.miles",
        phone_digits="5556604455",
        name="Casey Miles",
        aliases=("Harbor Light", "CM-664", "Agent Harbor"),
        shared_domain="gmail.com",
    ),
)

# Number of auto-generated identities layered on top of BASE_IDENTITIES.
AUTO_IDENTITY_COUNT = 180

FIRST_NAMES = (
    "Alex", "Jordan", "Taylor", "Riley", "Morgan", "Quinn", "Hayden", "Avery", "Dakota",
    "Sasha", "Rowan", "Emerson", "Skyler", "Reese", "Phoenix", "Elliot", "River",
    "Blake", "Harper", "Finley", "Sawyer", "Jules", "Arden", "Devon", "Casey",
)

LAST_NAMES = (
    "Hayes", "Brooks", "Monroe", "Chambers", "Lang", "Porter", "Sloan", "Archer",
    "Mercer", "Cole", "Bennett", "Ellis", "Parker", "Lawson", "Price", "Hart",
    "Wells", "Griffin", "Tanner", "Reid", "Harlow", "Sterling", "Rowe", "Lennox",
)

BEHAVIOR_TYPES = (
    "purchase",
    "location",
    "login",
    "support",
    "transaction",
)

CALLSIGNS = (
    "Shadow", "Silver", "Copper", "Crimson", "Azure", "Obsidian", "Evergreen",
    "Marble", "Tempest", "Nimbus", "Horizon", "Aurora", "Beacon", "Echo",
    "Vanguard", "Summit", "Hawkeye", "Oracle", "Vector", "Waypoint",
)

NOUNS = (
    "Harbor", "Fox", "Lark", "Falcon", "Harrier", "Ridge", "Beacon", "Quarry",
    "Spire", "Vale", "Bridge", "Atlas", "Signal", "Horizon", "Cascade", "Cipher",
    "Lantern", "Forge", "Anchor", "Current", "Compass", "Trace", "Harbor", "Grove",
)


def generate_aliases(base_label: str, slug: str, rng: random.Random) -> Sequence[str]:
    """Return a set of aliases for the identity."""
    parts = [
        base_label,
        f"{base_label} {rng.choice(['Cell', 'Node', 'Sig'])}",
        f"{base_label.split()[0]}-{rng.randint(100, 999)}",
        f"{slug.upper()}",
    ]
    rng.shuffle(parts)
    return tuple(parts[:3])


def generate_auto_identities(count: int, rng: random.Random) -> Sequence[DemoIdentity]:
    """Generate synthetic identities with deterministic attributes."""
    identities: List[DemoIdentity] = []
    for index in range(count):
        first = rng.choice(FIRST_NAMES)
        last = rng.choice(LAST_NAMES)
        name = f"{first} {last}"
        call = rng.choice(CALLSIGNS)
        noun = rng.choice(NOUNS)
        asset_label = f"{call} {noun}"
        slug = f"{call}-{noun}-{index:03d}".lower().replace(" ", "-")
        email_local = f"{first}.{last}.{index}".lower()
        phone_digits = f"555{index:07d}"[-10:]
        aliases = generate_aliases(asset_label, slug, rng)
        shared_domain = rng.choice(PUBLIC_EMAIL_DOMAINS) if rng.random() < 0.7 else None
        identities.append(
            DemoIdentity(
                slug=slug,
                asset_label=asset_label,
                email_local=email_local,
                phone_digits=phone_digits,
                name=name,
                aliases=aliases,
                shared_domain=shared_domain,
            )
        )
    return tuple(identities)


def format_phone(digits: str, rng: random.Random) -> str:
    """Return a formatted phone number with light randomisation."""
    styles = (
        f"+1-{digits[:3]}-{digits[3:6]}-{digits[6:]}",
        f"({digits[:3]}) {digits[3:6]}-{digits[6:]}",
        f"{digits[:3]}.{digits[3:6]}.{digits[6:]}",
        f"1-{digits[:3]}-{digits[3:6]}-{digits[6:]}",
        f"{digits[:3]}-{digits[3:6]}-{digits[6:]}",
    )
    return rng.choice(styles)


def mutate_name(name: str, rng: random.Random) -> str:
    """Return a lightly altered name to simulate inconsistent casing."""
    if rng.random() < 0.18:
        return name.upper()
    if rng.random() < 0.18:
        return name.lower()
    if rng.random() < 0.12:
        parts = name.split()
        if len(parts) == 2:
            return f"{parts[1]}, {parts[0]}"
    return name


def pick_asset_label(identity: DemoIdentity, config: TenantConfig, rng: random.Random) -> str:
    """Return an alias for the identity, allowing tenant-specific flavour."""
    aliases = list(identity.aliases)
    aliases.extend(
        (
            identity.asset_label,
            f"{config.alias_prefix}::{identity.slug}",
            f"{identity.asset_label}::{config.tenant_id}",
        )
    )
    rng.shuffle(aliases)
    return aliases[0]


def select_recipes(payload: Mapping[str, str]) -> Sequence[KeyRecipe]:
    """Return the recipes applicable to the provided payload."""
    available = []
    for recipe in DEFAULT_RECIPES:
        if all(field in payload for field in recipe.fields):
            available.append(recipe)
    return tuple(available)


def generate_behaviors(identity: DemoIdentity, tenant: TenantConfig, rng: random.Random) -> List[Dict[str, str]]:
    """Create synthetic behavioral events associated with the identity."""
    events: List[Dict[str, str]] = []
    event_count = rng.randint(1, 4)
    for offset in range(event_count):
        behavior = rng.choice(BEHAVIOR_TYPES)
        timestamp = rng.randint(1_700_000_000, 1_725_000_000) + offset * rng.randint(30, 600)
        if behavior == "purchase":
            detail = rng.choice(["phone", "tablet", "laptop", "smartwatch"])
        elif behavior == "location":
            detail = rng.choice(["store:nyc", "store:la", "kiosk:sf", "expo:berlin"])
        elif behavior == "login":
            detail = rng.choice(["mobile-app", "web-portal", "kiosk"])
        elif behavior == "support":
            detail = rng.choice(["chatbot", "call-center", "email-ticket"])
        else:
            detail = rng.choice(["payment", "refund", "renewal"])
        events.append(
            {
                "tenant_id": tenant.tenant_id,
                "type": behavior,
                "detail": detail,
                "timestamp": timestamp,
            }
        )
    return events


def make_tenant_anchor_id(tenant_id: str, recipe: str, link_target: str) -> str:
    """Return a stable identifier for the tenant-local anchor node."""
    sanitized_target = link_target.replace("::", "-")
    return f"tenant_asset::{tenant_id}::{recipe}::{sanitized_target}"


def build_payload(
    identity: DemoIdentity,
    config: TenantConfig,
    rng: random.Random,
    forced_flags: Dict[str, bool] | None = None,
) -> Dict[str, str]:
    """Construct a payload, optionally forcing inclusion/exclusion of fields."""
    forced_flags = forced_flags or {}
    include_email = forced_flags.get("email", rng.random() > 0.22)
    include_phone = forced_flags.get("phone", rng.random() > 0.18)
    include_name = forced_flags.get("name", rng.random() > 0.30)

    if not any((include_email, include_phone, include_name)):
        include_phone = True  # Ensure at least one attribute is present.

    payload: Dict[str, str] = {}
    if include_email:
        local = identity.email_local
        if rng.random() < 0.35:
            local = local.replace(".", "_")
        shared_domain = identity.shared_domain
        use_shared = None
        if forced_flags and "use_shared_email" in forced_flags:
            use_shared = forced_flags["use_shared_email"]
        elif shared_domain:
            use_shared = rng.random() < 0.55

        domain = config.email_domain
        if shared_domain and use_shared:
            domain = shared_domain

        email = f"{local}@{domain}"
        email = email.lower() if rng.random() < 0.6 else email.upper()
        payload["email"] = email

    if include_phone:
        payload["phone"] = format_phone(identity.phone_digits, rng)

    if include_name:
        payload["name"] = mutate_name(identity.name, rng)

    return payload


def forced_flags_for(identity: DemoIdentity, tenant_id: str) -> Dict[str, bool] | None:
    """Return deterministic field inclusion flags for specific scenarios."""
    if identity.slug == "shadow-fox":
        if tenant_id == "tenant_a":
            return {"email": True, "phone": True, "name": True, "use_shared_email": True}
        if tenant_id == "tenant_b":
            return {"email": True, "phone": True, "name": True, "use_shared_email": True}
        if tenant_id == "tenant_d":
            return {"email": True, "phone": True, "name": True, "use_shared_email": False}
    return None


def generate_demo_identities(seed: int) -> Sequence[DemoIdentity]:
    """Return the combined set of base identities and auto-generated ones."""
    rng = random.Random(seed)
    auto_identities = generate_auto_identities(AUTO_IDENTITY_COUNT, rng)
    return tuple(list(BASE_IDENTITIES) + list(auto_identities))


def generate_demo_dataset(seed: int = 42) -> Sequence[TenantDataset]:
    """Return a freshly generated demo dataset with cross-tenant variation."""
    rng = random.Random(seed)
    identities = generate_demo_identities(seed + 13)
    tenant_records: Dict[str, List[DemoRecord]] = {cfg.tenant_id: [] for cfg in TENANT_CONFIGS}

    for identity in identities:
        # Ensure each identity appears in at least two tenants.
        if identity.slug == "shadow-fox":
            chosen_configs = [cfg for cfg in TENANT_CONFIGS if cfg.tenant_id in {"tenant_a", "tenant_b", "tenant_d"}]
        else:
            min_count = 2
            max_count = min(len(TENANT_CONFIGS), 4)
            count = rng.randint(min_count, max_count)
            chosen_configs = rng.sample(TENANT_CONFIGS, count)

        for config in chosen_configs:
            flags = forced_flags_for(identity, config.tenant_id)
            payload = build_payload(identity, config, rng, flags)
            if not payload:
                continue
            recipes = select_recipes(payload)
            if not recipes:
                continue

            asset_label = pick_asset_label(identity, config, rng)
            behaviors = generate_behaviors(identity, config, rng)
            tenant_anchor_map = {
                recipe.name: make_tenant_anchor_id(config.tenant_id, recipe.name, f"asset::global::{identity.slug}")
                for recipe in recipes
            }
            tenant_records[config.tenant_id].append(
                DemoRecord(
                    asset_label=asset_label,
                    payload=payload,
                    link_target=f"asset::global::{identity.slug}",
                    recipes=recipes,
                    behaviors=(),
                    tenant_anchors=tenant_anchor_map,
                    entity_type=config.entity_type,
                )
            )

            for index, behavior in enumerate(behaviors):
                behavior_payload = dict(payload)
                behavior_type = behavior.get("type", "event")
                behavior_detail = behavior.get("detail", "")
                behavior_timestamp = behavior.get("timestamp")
                behavior_payload["event_type"] = behavior_type
                behavior_payload["event_detail"] = behavior_detail
                if behavior_timestamp is not None:
                    behavior_payload["event_timestamp"] = str(behavior_timestamp)
                behavior_recipes = select_recipes(behavior_payload)
                if not behavior_recipes:
                    continue
                behavior_label = f"{asset_label} :: {behavior_type}"
                behavior_target = f"behavior::{config.tenant_id}::{identity.slug}::{index:02d}"
                tenant_records[config.tenant_id].append(
                    DemoRecord(
                        asset_label=behavior_label,
                        payload=behavior_payload,
                        link_target=behavior_target,
                        recipes=behavior_recipes,
                        behaviors=(dict(behavior),),
                        tenant_anchors={},
                        entity_type="behavior",
                    )
                )

    datasets: List[TenantDataset] = []
    for config in TENANT_CONFIGS:
        records = tenant_records.get(config.tenant_id, [])
        if not records:
            continue
        datasets.append(
            TenantDataset(
                tenant_id=config.tenant_id,
                entity_type=config.entity_type,
                key_material=config.key_material,
                records=tuple(records),
            )
        )

    return tuple(datasets)


def _build_dik_index(entries: Sequence[Dict[str, object]]) -> Dict[str, Dict[str, object]]:
    index: Dict[str, Dict[str, object]] = {}
    for entry in entries:
        tenant_id = entry.get("tenant_id")
        asset_label = entry.get("asset_label")
        edge_targets = dict(entry.get("edge_targets", {}))
        default_target = entry.get("link_target")
        recipes = entry.get("recipes", [])
        for recipe_name, dik in (entry.get("dik_map") or {}).items():
            index[dik] = {
                "tenant_id": tenant_id,
                "asset_label": asset_label,
                "link_target": edge_targets.get(recipe_name, default_target),
                "entity_type": entry.get("entity_type"),
                "recipe": recipe_name if recipe_name in recipes else recipe_name,
            }
    return index


def _summarize_assets(
    service: DIKIngestionService,
    dik_index: Mapping[str, Mapping[str, object]],
) -> Dict[str, object]:
    edges = getattr(service.graph_store, "edges", tuple())
    edge_dicts = [
        {
            "source": edge.source,
            "target": edge.target,
            "edge_type": edge.edge_type,
            "metadata": dict(edge.metadata or {}),
        }
        for edge in edges
    ]
    assets: Dict[str, Dict[str, object]] = {}
    for edge in edges:
        info = assets.setdefault(
            edge.target,
            {
                "edge_type": edge.edge_type,
                "sources": [],
                "tenants": set(),
            },
        )
        meta = dik_index.get(edge.source, {})
        info["sources"].append(
            {
                "dik": edge.source,
                "tenant_id": meta.get("tenant_id"),
                "asset_label": meta.get("asset_label"),
                "entity_type": meta.get("entity_type"),
                "recipe": (edge.metadata or {}).get("recipe"),
            }
        )
        tenant_id = meta.get("tenant_id")
        if tenant_id:
            info["tenants"].add(tenant_id)

    asset_summaries = [
        {
            "link_target": link_target,
            "edge_type": details["edge_type"],
            "tenants": sorted(details["tenants"]),
            "dik_count": len(details["sources"]),
            "sources": details["sources"],
        }
        for link_target, details in sorted(assets.items())
    ]

    return {
        "edge_count": len(edge_dicts),
        "edges": edge_dicts,
        "assets": asset_summaries,
    }


def _group_entries_by_tenant(entries: Sequence[Dict[str, object]]) -> List[Dict[str, object]]:
    grouped: Dict[tuple[str, str], Dict[str, object]] = {}
    for entry in entries:
        key = (entry.get("tenant_id"), entry.get("entity_type"))
        bucket = grouped.setdefault(
            key,
            {
                "tenant_id": entry.get("tenant_id"),
                "entity_type": entry.get("entity_type"),
                "records": [],
            },
        )
        bucket["records"].append(
            {
                "asset_label": entry.get("asset_label"),
                "link_target": entry.get("link_target"),
                "entity_type": entry.get("entity_type"),
                "record_id": entry.get("record_id"),
                "recipes": entry.get("recipes", []),
                "raw_payload": entry.get("raw_payload", {}),
                "normalized_payload": entry.get("normalized_payload", {}),
                "dik_map": entry.get("dik_map", {}),
                "edge_targets": entry.get("edge_targets", {}),
                "behaviors": entry.get("behaviors", []),
            }
        )
    return list(grouped.values())


def build_summary(
    service: DIKIngestionService,
    entries: Sequence[Dict[str, object]],
    audit_log,
) -> Dict[str, object]:
    """Aggregate tenants, graph, and audit information."""
    dik_index = _build_dik_index(entries)
    graph_summary = _summarize_assets(service, dik_index)
    tenants_data = _group_entries_by_tenant(entries)

    audit_records = [
        {
            "subject": record.subject,
            "action": record.action,
            "metadata": dict(record.metadata),
        }
        for record in audit_log
    ]

    return {
        "tenants": tenants_data,
        "graph": graph_summary,
        "audit": {
            "event_count": len(audit_records),
            "records": audit_records,
        },
    }


def load_demo_dataset(
    service: DIKIngestionService,
    key_manager: KeyManager,
    dataset: Sequence[TenantDataset] | None = None,
    *,
    seed: int = 42,
    on_ingest: Callable[[Dict[str, object]], None] | None = None,
) -> Dict[str, object]:
    """Load the demo dataset into the provided service, returning a summary."""
    dataset = dataset or generate_demo_dataset(seed=seed)
    entries: List[Dict[str, object]] = []

    for tenant in dataset:
        descriptor = KeyDescriptor(scope="tenant", identifier=tenant.tenant_id, version=1)
        key_manager.register_key(descriptor, tenant.key_material)

        for record in tenant.records:
            recipes = record.recipes or DEFAULT_RECIPES
            recipes = tuple(recipe for recipe in recipes if all(field in record.payload for field in recipe.fields))
            if not recipes:
                continue

            record_entity_type = record.entity_type or tenant.entity_type
            result: IngestionResult = service.ingest(
                tenant_id=tenant.tenant_id,
                entity_type=record_entity_type,
                key_descriptor=descriptor,
                raw_payload=dict(record.payload),
                recipes=recipes,
                link_target=record.link_target,
            )

            edge_targets: Dict[str, str] = {}
            for edge in result.edges:
                recipe_name = (edge.metadata or {}).get("recipe")
                if recipe_name:
                    edge_targets[recipe_name] = edge.target

            entry: Dict[str, object] = {
                "tenant_id": tenant.tenant_id,
                "entity_type": record_entity_type,
                "asset_label": record.asset_label,
                "link_target": record.link_target,
                "recipes": [recipe.name for recipe in recipes],
                "raw_payload": dict(record.payload),
                "normalized_payload": dict(result.normalized_payload),
                "dik_map": dict(result.dik_map),
                "edge_targets": edge_targets,
                "behaviors": [dict(behavior) for behavior in record.behaviors],
                "record_id": f"{tenant.tenant_id}::{record.link_target}::{len(entries)}",
            }
            entries.append(entry)
            if on_ingest:
                on_ingest(entry)

    return build_summary(service, entries, service.audit_log)
