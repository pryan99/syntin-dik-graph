# Repository Guidelines

## Project Structure & Module Organization
Use `syntin_dik_prd.md` as the canonical map for feature boundaries. House runtime code in `syntin_dik/` as a Python package, with subpackages such as `syntin_dik/normalization`, `syntin_dik/keys`, `syntin_dik/dik`, `syntin_dik/graph`, `syntin_dik/rotation`, `syntin_dik/audit`, and orchestration code under `syntin_dik/ingest`. Keep service adapters under `syntin_dik/adapters/` (Kafka, KMS, database) so they can be swapped in tests. Place SQL migrations in `migrations/` (versioned `YYYYMMDDHHMM_description.sql`), configs in `configs/`, and notebooks or extra docs in `docs/`. Mirror the package layout in `tests/` (e.g., `tests/normalization/test_email.py`) to keep fixtures close to the code.

## Build, Test, and Development Commands
Create a virtual environment (`python -m venv .venv && source .venv/bin/activate`) and install dependencies with `pip install -e .[dev]` (metadata lives in `pyproject.toml`). Use `make bootstrap` to recreate the environment, `make lint` for static checks, `make test` to run `pytest`, and `make run-local` to execute a local ingestion demo (Kafka and Postgres mocks). When working without `make`, run `pytest -m "not slow"` for unit coverage and `pytest -m slow` before merging large features.

### Graph API
Spin up the exploratory REST surface with `uvicorn syntin_dik.ingest.api:app --reload` (add `--port 9000` to match local tooling). It exposes `/ingest` for registering test payloads, `/graph/edges` and `/graph/nodes/{node}/neighbors` for inspecting relationships, `/demo/populate` (optionally pass `?seed=123` for reproducible randomness) for loading the multi-tenant sample dataset, `/report/summary` for a consolidated tenant/graph/audit view, `/graph/network` for a D3-ready node/edge payload, plus `/audit` for the raw trail. The root path now serves a lightweight frontend (`syntin_dik/ingest/ui/`) with tabs for tenants (including behavior traces, payload detail, and per-person DIK/behavior graphs), an interactive D3 force-directed graph (zoom/pan controls, tooltips, recipe legend, tenant/recipe toggles, and optional asset hiding for tenant-only slices), a linked-asset view that pairs tenant cards with a focused petal graph, and the audit log so you can explore overlaps visually.

## Coding Style & Naming Conventions
Adopt 4-space indentation and type hints everywhere. Run `ruff check .` and `black .` before committing; both should have matching settings in `pyproject.toml`. Module names stay lowercase with underscores (`syntin_dik/link_domain`). Classes use `PascalCase`, while functions and variables stay `snake_case`. Recipes and domain identifiers should be kebab-case (`email-phone`), matching the PRD’s terminology.

## Testing Guidelines
Rely on `pytest` with fixtures under `tests/fixtures/`. Name tests `test_<behavior>` and integrate contract tests for each external adapter (`tests/adapters/`). Maintain ≥90% coverage on `syntin_dik/` (enforced via `pytest --cov=syntin_dik --cov-fail-under=90`). Include golden vectors for DIK generation to lock deterministic outputs, and mock KMS/Graph dependencies in unit tests while keeping an integration suite that spins up local Postgres/Neo4j containers when needed.

## Commit & Pull Request Guidelines
Follow Conventional Commits (`feat(normalization): add email sanitizer`). Keep bodies concise, referencing tickets (`Refs SYNTIN-123`). Squash commits before merging. Pull requests must describe scope, list affected modules, call out schema changes, and attach evidence (command output, screenshots, or diffstats). Tag reviewers for security, data, and infra whenever their components change, and ensure CI (lint + tests) is green prior to requesting merge.

## Security & Configuration Notes
Never commit secrets or generated DIKs. Load keys and domain secrets through environment variables (`KEY_MANAGER__TENANT_A`), and document required settings in `.env.example`. Redact PII in logs and unit fixtures, and rotate sample keys quarterly even in development snapshots.
