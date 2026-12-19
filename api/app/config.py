"""Settings loaded from the environment (.env at the repo root or in api/)."""

from __future__ import annotations

import math
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

API_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = API_DIR.parent
load_dotenv(REPO_DIR / ".env")
load_dotenv(API_DIR / ".env")


def _env(name: str, default: str = "") -> str:
    value = os.environ.get(name, "").strip()
    return value or default


def _agent_credit_budget() -> float:
    budget = float(_env("ASSAY_AGENT_CREDIT_BUDGET", "16"))
    if not math.isfinite(budget) or budget < 0:
        raise ValueError("ASSAY_AGENT_CREDIT_BUDGET must be finite and non-negative")
    return budget


@dataclass
class Settings:
    crustdata_api_key: str = field(default_factory=lambda: _env("CRUSTDATA_API_KEY"))
    llm_model: str = field(default_factory=lambda: _env("LLM_MODEL"))
    llm_api_key: str = field(default_factory=lambda: _env("LLM_API_KEY"))
    llm_fallback_model: str = field(default_factory=lambda: _env("LLM_FALLBACK_MODEL"))
    searxng_url: str = field(default_factory=lambda: _env("SEARXNG_URL"))
    db_path: str = field(default_factory=lambda: _env("ASSAY_DB_PATH", str(API_DIR / "assay.db")))
    sanctions_cache_dir: Path = field(
        default_factory=lambda: Path(_env("ASSAY_SANCTIONS_CACHE_DIR", str(API_DIR / "data" / "sanctions"))).expanduser()
    )
    signing_key_path: str = field(
        default_factory=lambda: os.path.expanduser(_env("ASSAY_SIGNING_KEY_PATH", "~/.assay/ed25519.key"))
    )
    freshness_days: int = field(default_factory=lambda: int(_env("ASSAY_FRESHNESS_DAYS", "90")))
    cors_origins: list[str] = field(
        default_factory=lambda: [o for o in _env("ASSAY_CORS_ORIGINS", "http://localhost:3000").split(",") if o]
    )
    offline: bool = field(default_factory=lambda: _env("ASSAY_OFFLINE") == "1")
    agent_max_steps: int = field(default_factory=lambda: max(0, int(_env("ASSAY_AGENT_MAX_STEPS", "6"))))
    agent_credit_budget: float = field(default_factory=_agent_credit_budget)

    @property
    def faults(self) -> set[str]:
        # Read live so tests and the chaos runner can toggle faults at runtime.
        return {f.strip() for f in os.environ.get("ASSAY_FAULTS", "").split(",") if f.strip()}


settings = Settings()
