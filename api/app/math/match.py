"""MATH.md section 7: entity resolution scoring."""

from __future__ import annotations

import re

from rapidfuzz import fuzz

SUFFIXES = re.compile(r"\b(private limited|pvt\.?|ltd\.?|limited|llp|inc\.?|co\.?|company|india)\b", re.I)


def clean_name(name: str) -> str:
    s = SUFFIXES.sub(" ", name.lower())
    s = re.sub(r"[^a-z0-9 ]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def registrable(domain: str | None) -> str:
    if not domain:
        return ""
    d = re.sub(r"^https?://", "", domain.lower()).split("/")[0].removeprefix("www.")
    parts = d.split(".")
    if len(parts) >= 3 and parts[-2] in ("co", "com", "net", "org", "gov", "ac") and len(parts[-1]) == 2:
        return ".".join(parts[-3:])
    return ".".join(parts[-2:])


def name_sim(a: str, b: str) -> float:
    return fuzz.token_set_ratio(clean_name(a), clean_name(b)) / 100


def score(applicant: str, domain: str | None, city: str | None, cand_name: str, cand_domains: list[str],
          cand_locations: str) -> dict:
    ns = name_sim(applicant, cand_name) if applicant else 0.0
    dm = 1.0 if domain and registrable(domain) in {registrable(d) for d in cand_domains if d} else 0.0
    lm = 1.0 if city and city.lower() in (cand_locations or "").lower() else 0.0
    if domain:
        total = 0.5 * ns + 0.3 * dm + 0.2 * lm
    else:
        # no domain claimed: the domain term is unknown, not a mismatch, so weights are renormalised
        # over the evidence we have (NOTES.md 13:50)
        total = (0.5 * ns + 0.2 * lm) / 0.7
    return {"name_sim": round(ns, 3), "domain_match": dm if domain else None, "location_match": lm,
            "score": round(total, 3)}
