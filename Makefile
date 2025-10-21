SHELL := /bin/bash
.ONESHELL:

VENV := .venv
PYTHON := python3
VENV_PYTHON := $(VENV)/bin/python
UI_DIR := syntin_dik/ingest/ui

.PHONY: bootstrap lint test run-local run-graph run-ui run

bootstrap:
	$(PYTHON) -m venv $(VENV)
	source $(VENV)/bin/activate
	$(VENV_PYTHON) -m pip install --upgrade pip setuptools wheel
	if [ -f requirements-dev.txt ]; then \
		$(VENV_PYTHON) -m pip install -r requirements-dev.txt; \
	elif [ -f pyproject.toml ]; then \
		$(VENV_PYTHON) -m pip install -e .[dev]; \
	else \
		echo "Add requirements-dev.txt or pyproject.toml to manage dependencies."; \
	fi

lint:
	if [ -d $(VENV) ]; then source $(VENV)/bin/activate; fi
	if command -v ruff >/dev/null 2>&1; then \
		ruff check syntin_dik tests; \
	else \
		echo "ruff not found; install it with 'pip install ruff'."; \
	fi
	if command -v black >/dev/null 2>&1; then \
		black --check syntin_dik tests; \
	else \
		echo "black not found; install it with 'pip install black'."; \
	fi

test:
	if [ -d $(VENV) ]; then source $(VENV)/bin/activate; fi
	if command -v pytest >/dev/null 2>&1; then \
		pytest -m "not slow"; \
	else \
		echo "pytest not found; install it with 'pip install pytest'."; \
	fi

run-local:
	if [ -d $(VENV) ]; then source $(VENV)/bin/activate; fi
	if [ -x $(VENV_PYTHON) ]; then \
		RUNNER=$(VENV_PYTHON); \
	else \
		RUNNER=$(PYTHON); \
	fi; \
	$$RUNNER scripts/run_local.py

run-graph:
	if [ ! -d $(VENV) ]; then \
		$(MAKE) bootstrap; \
	fi
	source $(VENV)/bin/activate
	if ! command -v uvicorn >/dev/null 2>&1; then \
		pip install uvicorn; \
	fi
	uvicorn syntin_dik.ingest.api:app --host 127.0.0.1 --port 9000

run-ui:
	cd $(UI_DIR)
	if [ ! -d node_modules ]; then \
		npm install; \
	fi
	npm run dev -- --host 127.0.0.1 --port 5173

run:
	set -euo pipefail
	if [ ! -d $(VENV) ]; then \
		$(MAKE) bootstrap; \
	fi
	source $(VENV)/bin/activate
	if ! command -v uvicorn >/dev/null 2>&1; then \
		pip install uvicorn; \
	fi
	uvicorn syntin_dik.ingest.api:app --host 127.0.0.1 --port 9000 &
	GRAPH_PID=$$!
	trap 'kill $$GRAPH_PID 2>/dev/null || true' EXIT
	cd $(UI_DIR)
	if [ ! -d node_modules ]; then \
		npm install; \
	fi
	npm run dev -- --host 127.0.0.1 --port 5173
