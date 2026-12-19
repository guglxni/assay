"""MATH.md section 5: FActScore-style share of verified claims, plain and materiality-weighted."""

from __future__ import annotations


def scores(facts: list[dict]) -> dict:
    """facts: [{state, material}]"""
    total = len(facts)
    verified = sum(1 for f in facts if f["state"] == "verified")
    wsum = sum(f["material"] for f in facts)
    wver = sum(f["material"] for f in facts if f["state"] == "verified")
    return {"verified": verified, "total": total,
            "share": round(verified / total, 4) if total else 0.0,
            "materiality_weighted": round(wver / wsum, 4) if wsum else 0.0}
