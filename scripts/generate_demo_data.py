#!/usr/bin/env python3
"""Generate the multi-tenant demo dataset and print a summary."""

import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from syntin_dik.ingest.api import AppState  # noqa: E402
from syntin_dik.ingest.demo import load_demo_dataset  # noqa: E402


def main() -> None:
    seed = int(sys.argv[1]) if len(sys.argv) > 1 else 42
    state = AppState()
    summary = load_demo_dataset(state.service, state.key_manager, seed=seed)
    print(json.dumps(summary, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
