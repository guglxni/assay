"""MATH.md section 8: group health premium on verified exposure. All rates ILLUSTRATIVE.

P = N x r_base(SI) x m_industry x m_location x m_size x (1 + L_unc) x (1 + L_exp)

Pricing refuses any factor listed in guidelines.prohibited_rating_factors.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

UNCERTAIN = {"unverifiable", "stale"}


class ProhibitedFactorError(ValueError):
    pass


@dataclass
class FactIn:
    fact_id: str
    field: str
    claimed: str
    state: str
    material: int
    observed: str | None = None
    source: str | None = None


@dataclass
class Worksheet:
    rows: list[dict] = field(default_factory=list)
    premium_unrounded: float = 0.0
    premium_inr: int = 0
    lives: int = 0
    referral_forced: bool = False
    rates_version: str = ""
    illustrative: bool = True

    def as_dict(self) -> dict:
        return {"rows": self.rows, "premium_unrounded": round(self.premium_unrounded, 2),
                "premium_inr": self.premium_inr, "lives": self.lives, "referral_forced": self.referral_forced,
                "rates_version": self.rates_version, "illustrative": True}


def check_factors(used: list[str], prohibited: list[str]) -> None:
    bad = sorted({f.lower() for f in used} & {p.lower() for p in prohibited})
    if bad:
        raise ProhibitedFactorError(f"Prohibited rating factor(s) requested: {', '.join(bad)}")


def industry_key(text: str | None, rates: dict) -> str:
    t = (text or "").lower()
    if any(k in t for k in ("logistic", "transport", "freight", "courier", "supply chain", "trucking", "warehous")):
        return "logistics"
    if any(k in t for k in ("software", "it services", "information technology", "it consulting", "saas")):
        return "it_services"
    if "manufactur" in t:
        return "manufacturing"
    return "default"


def _round(x: float, to: int) -> int:
    return int(math.floor(x / to + 0.5) * to)


def price(facts: list[FactIn], sum_insured: int, rates: dict, guidelines: dict,
          extra_factors: list[str] | None = None) -> Worksheet:
    used = list(rates["rating_factors"]) + list(extra_factors or [])
    check_factors(used, guidelines.get("prohibited_rating_factors", []))
    tau = guidelines["tolerance"]["headcount"]
    ws = Worksheet(rates_version=rates["version"])

    # lives
    hc = next((f for f in facts if f.field == "headcount"), None)
    if hc is None:
        raise ValueError("No headcount claim to price on")
    c = int(float(hc.claimed))
    if hc.state == "differs" and hc.observed is not None:
        n = max(c, math.ceil(float(hc.observed) * (1 - tau)))
        ws.referral_forced = True
        why = f"differs: max(claimed {c}, observed {hc.observed} x (1 - {tau}))"
    else:
        n = c
        why = {"verified": "verified: claimed value"}.get(hc.state, f"{hc.state}: claimed value plus loading")
    ws.lives = n
    ws.rows.append({"factor": "lives", "value": n, "fact_id": hc.fact_id, "source": hc.source, "note": why})

    # base rate
    key = str(sum_insured)
    if key not in rates["base_rate_per_life"]:
        key = min(rates["base_rate_per_life"], key=lambda k: abs(int(k) - sum_insured))
    base = rates["base_rate_per_life"][key]
    ws.rows.append({"factor": "base_rate", "value": base, "fact_id": None, "source": "rates.yaml",
                    "note": f"per life at sum insured Rs {int(key):,}", "illustrative": True})

    # industry: verified industry uses the claim, otherwise the default factor
    ind = next((f for f in facts if f.field == "industry"), None)
    ikey = industry_key(ind.claimed if ind and ind.state == "verified" else
                        (ind.observed if ind and ind.state == "differs" else None), rates)
    m_ind = rates["industry_factor"].get(ikey, rates["industry_factor"]["default"])
    ws.rows.append({"factor": "industry", "value": m_ind, "fact_id": ind.fact_id if ind else None,
                    "source": ind.source if ind else None, "note": ikey, "illustrative": True})

    # location: share of offices that are verified and in a metro
    offices = [f for f in facts if f.field == "office"]
    metros = {m.lower() for m in rates["metro_cities"]}
    verified_metro = [f for f in offices if f.state == "verified" and f.claimed.lower() in metros]
    share = len(verified_metro) / len(offices) if offices else 0.0
    m_loc = 1 + rates["metro_uplift"] * share
    ws.rows.append({"factor": "location", "value": round(m_loc, 4),
                    "fact_id": ",".join(f.fact_id for f in verified_metro) or None, "source": None,
                    "note": f"{len(verified_metro)} of {len(offices)} offices verified in metro cities",
                    "illustrative": True})

    # size band
    m_size = next(b["factor"] for b in rates["size_band"] if n <= b["max_lives"])
    ws.rows.append({"factor": "size", "value": m_size, "fact_id": hc.fact_id, "source": None,
                    "note": f"{n} lives", "illustrative": True})

    # uncertainty loading: per unverifiable or stale material fact, capped
    unc = [f for f in facts if f.material >= 3 and f.state in UNCERTAIN]
    l_unc = min(rates["uncertainty_loading_per_fact"] * len(unc), rates["uncertainty_loading_cap"])
    ws.rows.append({"factor": "uncertainty_loading", "value": round(l_unc, 4),
                    "fact_id": ",".join(f.fact_id for f in unc) or None, "source": None,
                    "note": f"{len(unc)} material fact(s) unverified or stale", "illustrative": True})

    l_exp = rates["expense_loading"]
    ws.rows.append({"factor": "expense_loading", "value": l_exp, "fact_id": None, "source": "rates.yaml",
                    "note": "", "illustrative": True})

    p = n * base * m_ind * m_loc * m_size * (1 + l_unc) * (1 + l_exp)
    ws.premium_unrounded = p
    ws.premium_inr = _round(p, rates["round_to"])
    return ws


def one_question(facts: list[FactIn], sum_insured: int, rates: dict, guidelines: dict) -> dict | None:
    """The uncertain or differing material fact whose resolution moves the premium most (MATH.md section 9)."""
    base = price(facts, sum_insured, rates, guidelines).premium_unrounded
    best = None
    for f in facts:
        if f.material < 3 or f.state not in UNCERTAIN | {"differs", "conflicting"}:
            continue
        alt = [FactIn(**{**x.__dict__, "state": "verified"}) if x.fact_id == f.fact_id else x for x in facts]
        delta = base - price(alt, sum_insured, rates, guidelines).premium_unrounded
        if best is None or abs(delta) > abs(best["delta_premium_inr"]):
            best = {"fact_id": f.fact_id, "field": f.field, "claimed": f.claimed, "observed": f.observed,
                    "state": f.state, "delta_premium_inr": _round(delta, 100)}
    return best
