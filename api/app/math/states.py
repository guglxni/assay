"""MATH.md section 4: the five fact states, evaluated in order. Returns (state, rule, best)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from ..util import parse_iso
from .confidence import agrees


@dataclass
class Obs:
    id: str
    source: str
    value: str
    as_of: str
    confidence: float


def assign_state(field: str, claimed: str, obs: list[Obs], tolerance: dict, freshness_days: int,
                 min_conf: float = 0.7, weak_below: float = 0.5,
                 now: datetime | None = None) -> tuple[str, int, Obs | None]:
    now = now or datetime.now(UTC)
    strong_enough = [o for o in obs if o.confidence >= weak_below]
    # 1. unverifiable
    if not strong_enough:
        return "unverifiable", 1, None
    best = max(strong_enough, key=lambda o: o.confidence)
    # 2. stale: best is older than the window and no fresher one exists
    window = timedelta(days=freshness_days)
    if all(now - parse_iso(o.as_of) > window for o in strong_enough):
        return "stale", 2, best
    strong = [o for o in obs if o.confidence >= min_conf]
    # 3. conflicting: two strong observations disagree with each other beyond tolerance
    for i, a in enumerate(strong):
        for b in strong[i + 1:]:
            if not _safe_agree(field, a.value, b.value, tolerance):
                return "conflicting", 3, best
    # 4. verified / 5. differs (need q >= min_conf)
    if best.confidence >= min_conf:
        if _safe_agree(field, claimed, best.value, tolerance):
            return "verified", 4, best
        return "differs", 5, best
    return "unverifiable", 1, best


def _safe_agree(field: str, a: str, b: str, tol: dict) -> bool:
    try:
        return agrees(field, a, b, tol)
    except (ValueError, TypeError):
        return False
