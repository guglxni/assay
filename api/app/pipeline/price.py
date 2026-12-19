"""Price: premium worksheet on verified exposure from rates.yaml (ILLUSTRATIVE)."""

from __future__ import annotations

from .. import rules
from ..math.pricing import FactIn, price
from ..orchestrator import StepContext, step
from .common import claim_values, facts_with_evidence


def fact_inputs(facts: list[dict]) -> list[FactIn]:
    out = []
    for f in facts:
        out.append(FactIn(fact_id=f["fact_id"], field=f["field"], claimed=f["claimed_value"], state=f["state"],
                          material=f["material"], observed=f["observed"], source=f["source"]))
    # when the submission contradicts itself on headcount, price on the higher defensible exposure
    hcs = [x for x in out if x.field == "headcount"]
    if len(hcs) > 1:
        keep = max(hcs, key=lambda x: float(x.claimed))
        out = [x for x in out if x.field != "headcount" or x is keep]
    return out


def sum_insured(conn, sid) -> tuple[int, bool]:
    vals = [v for v in claim_values(conn, sid, "sum_insured") if v.isdigit()]
    return (int(vals[0]), False) if vals else (300000, True)


@step("price")
async def price_step(ctx: StepContext) -> dict:
    facts = facts_with_evidence(ctx.conn, ctx.submission_id)
    fi = fact_inputs(facts)
    si, defaulted = sum_insured(ctx.conn, ctx.submission_id)
    if not any(f.field == "headcount" for f in fi):
        return {"summary": "Not priced: the submission gives no headcount", "worksheet": None,
                "sum_insured": si, "sum_insured_defaulted": defaulted}
    ws = price(fi, si, rules.rates(), rules.guidelines())
    return {"summary": f"Premium Rs {ws.premium_inr:,} (illustrative) on {ws.lives} lives",
            "worksheet": ws.as_dict(), "sum_insured": si, "sum_insured_defaulted": defaulted}
