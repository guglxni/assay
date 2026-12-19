"""MATH.md sections 2 and 3: relative difference, tolerance, observation confidence."""

from __future__ import annotations

import re
from datetime import UTC, datetime

from rapidfuzz import fuzz

from ..util import parse_iso


def rel_diff(c: float, o: float) -> float:
    return abs(c - o) / max(o, 1)


def freshness(as_of: str, half_life_days: float, now: datetime | None = None) -> float:
    age = ((now or datetime.now(UTC)) - parse_iso(as_of)).total_seconds() / 86400
    return 2 ** (-max(age, 0) / half_life_days)


def confidence(weight: float, as_of: str, half_life_days: float, now: datetime | None = None) -> float:
    return round(weight * freshness(as_of, half_life_days, now), 4)


def norm_text(s: str) -> str:
    return re.sub(r"[^a-z0-9 ]", " ", s.lower()).strip()


def agrees(field: str, claimed: str, observed: str, tolerance: dict) -> bool:
    if field == "headcount":
        return rel_diff(float(claimed), float(observed)) <= tolerance["headcount"]
    if field == "founded_year":
        return abs(int(claimed) - int(observed)) <= tolerance["founded_year"]
    if field == "office_count":
        return int(claimed) == int(observed)
    if field == "industry":
        from .pricing import industry_key

        ka, kb = industry_key(claimed, {}), industry_key(observed, {})
        if ka != "default" or kb != "default":
            return ka == kb
    a, b = norm_text(claimed), norm_text(observed)
    return a == b or fuzz.token_set_ratio(a, b) >= 90
