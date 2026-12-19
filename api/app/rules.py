"""guidelines.yaml and rates.yaml, loaded once from disk (never from model output)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import yaml

API = Path(__file__).resolve().parent.parent


@lru_cache(maxsize=1)
def guidelines() -> dict:
    return yaml.safe_load((API / "guidelines.yaml").read_text())


@lru_cache(maxsize=1)
def rates() -> dict:
    return yaml.safe_load((API / "rates.yaml").read_text())
