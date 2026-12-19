"""Per-run LLM configuration (bring your own key).

The user's model and key arrive in request headers and are held here, in memory
only, for the run of that submission. They are never written anywhere.
"""

from __future__ import annotations

from dataclasses import dataclass

from . import secrets
from .config import settings

HEADER_MODEL = "x-assay-llm-model"
HEADER_KEY = "x-assay-llm-key"


@dataclass(frozen=True)
class LLMConfig:
    model: str
    api_key: str
    source: str  # "user" or "server"

    def __repr__(self) -> str:  # never print the key
        return f"LLMConfig(model={self.model!r}, source={self.source!r}, api_key=[REDACTED])"

    @property
    def provider(self) -> str:
        return self.model.split("/", 1)[0] if "/" in self.model else "unknown"


_runs: dict[str, LLMConfig] = {}


def from_headers(headers) -> LLMConfig | None:
    model = (headers.get(HEADER_MODEL) or "").strip()
    key = (headers.get(HEADER_KEY) or "").strip()
    if key:
        secrets.register(key)
        return LLMConfig(model=model or settings.llm_model, api_key=key, source="user")
    if model and settings.llm_api_key:
        return None  # a model without a key falls back to the server default as a whole
    return None


def bind(submission_id: str, cfg: LLMConfig | None) -> None:
    if cfg is not None:
        _runs[submission_id] = cfg


def release(submission_id: str) -> None:
    cfg = _runs.pop(submission_id, None)
    if cfg and cfg.source == "user" and cfg not in _runs.values():
        secrets.forget(cfg.api_key)


def resolve(submission_id: str | None) -> LLMConfig | None:
    if submission_id and submission_id in _runs:
        return _runs[submission_id]
    if settings.llm_model and settings.llm_api_key:
        secrets.register(settings.llm_api_key)
        return LLMConfig(model=settings.llm_model, api_key=settings.llm_api_key, source="server")
    return None
