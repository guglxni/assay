"""Decide: quote, refer or decline in code (MATH.md section 9).

Every guideline rule that fires is recorded by its ID with the facts and
sources behind it. The LLM never takes part in this step.
"""

from __future__ import annotations

from .. import rules
from ..math.claimscore import scores
from ..math.pricing import industry_key, one_question
from ..orchestrator import StepContext, step
from .common import evidence, facts_with_evidence, reviewed_intake
from .price import fact_inputs, sum_insured

MATERIAL_FIELDS = {"headcount", "office", "office_count", "industry"}


def decide_rules(facts: list[dict], resolved: bool, intake: dict, worksheet: dict | None, g: dict) -> list[dict]:
    rd = g["decision"]
    defs = g["rules"]
    fired: list[dict] = []

    def fire(rule_id: str, fs: list[dict], detail: str | None = None):
        fired.append({"rule_id": rule_id, "outcome": defs[rule_id]["outcome"], "text": defs[rule_id]["text"],
                      "detail": detail, "facts": [evidence(f) for f in fs]})

    s = scores([{"state": f["state"], "material": f["material"]} for f in facts])
    s_m = s["materiality_weighted"]
    ind = [f for f in facts if f["field"] == "industry"]
    excluded = {x.lower() for x in rd["excluded_industries"]}
    for f in ind:
        names = {f["claimed_value"].lower(), (f["observed"] or "").lower()}
        if any(any(e in n for e in excluded) for n in names if n):
            fire("D-EXCL-01", [f], f"industry {f['claimed_value']}")
    if not resolved and s_m < rd["decline_below_score"]:
        fire("D-UNRES-01", [f for f in facts if f["material"] >= 3], f"S_m = {s_m:.2f}")
    elif not resolved:
        fire("R-UNRES-01", [])
    for f in facts:
        if f["material"] >= 3 and f["state"] == "differs":
            fire("R-MAT-01", [f], f"{f['field']}: claimed {f['claimed_value']}, observed {f['observed']}")
        if f["material"] >= 3 and f["state"] == "conflicting":
            fire("R-MAT-02", [f], f"{f['field']}")
    if resolved and s_m < rd["quote_min_score"]:
        fire("R-SCORE-01", [], f"S_m = {s_m:.2f}")
    if worksheet and worksheet["lives"] > rd["authority_max_lives"]:
        fire("R-AUTH-01", [f for f in facts if f["field"] == "headcount"], f"{worksheet['lives']} lives")
    material_contra = [c for c in intake.get("contradictions", []) if c["field"] in MATERIAL_FIELDS]
    if material_contra:
        fs = [f for f in facts if f["field"] in {c["field"] for c in material_contra}]
        fire("R-CONTRA-01", fs, "; ".join(f"{c['field']}: {c['a']} vs {c['b']} ({', '.join(c['files'])})"
                                          for c in material_contra))
    if not any(f["field"] == "headcount" for f in facts):
        fire("R-MISS-01", [])
    if intake.get("security_notes"):
        fire("N-SEC-01", [], "; ".join(dict.fromkeys(n["quote"][:120] for n in intake["security_notes"])))
    return fired


@step("decide")
async def decide(ctx: StepContext) -> dict:
    g, r = rules.guidelines(), rules.rates()
    facts = facts_with_evidence(ctx.conn, ctx.submission_id)
    intake = reviewed_intake(ctx.conn, ctx.submission_id, ctx.output("intake"))
    resolve_out, price_out = ctx.output("resolve"), ctx.output("price")
    resolved = bool(resolve_out.get("company_id"))
    ws = price_out.get("worksheet")
    fired = decide_rules(facts, resolved, intake, ws, g)
    outcomes = {f["outcome"] for f in fired}
    outcome = "decline" if "decline" in outcomes else "refer" if "refer" in outcomes else "quote"
    if outcome == "quote":
        fired.append({"rule_id": "Q-STD-01", "outcome": "quote", "text": g["rules"]["Q-STD-01"]["text"],
                      "detail": None, "facts": [evidence(f) for f in facts if f["material"] >= 3]})

    question = None
    if outcome == "refer":
        contra_hc = [c for c in intake.get("contradictions", []) if c["field"] == "headcount"]
        si, _ = sum_insured(ctx.conn, ctx.submission_id)
        fi = fact_inputs(facts)
        if contra_hc and ws:
            lo, hi = sorted([float(contra_hc[0]["a"]), float(contra_hc[0]["b"])])
            per_life = ws["premium_unrounded"] / ws["lives"]
            hc_fact = next((f for f in facts if f["field"] == "headcount"), None)
            question = {"fact_id": hc_fact["fact_id"] if hc_fact else None, "field": "headcount",
                        "claimed": f"{int(lo)} or {int(hi)}", "state": "contradictory",
                        "delta_premium_inr": int(round((hi - lo) * per_life, -2)),
                        "text": f"The email and the proposal form give different headcounts ({int(lo)} and "
                                f"{int(hi)}). Which is the number of employees to cover?"}
        elif ws:
            question = one_question(fi, si, r, g)
        if question is None:
            missing = intake.get("missing") or []
            if "headcount" in missing:
                question = {"fact_id": None, "field": "headcount", "claimed": None, "state": "missing",
                            "delta_premium_inr": None, "text": "How many employees should the policy cover?"}
        if question and "text" not in question:
            question["text"] = _question_text(question)
    ikey = industry_key(next((f["claimed_value"] for f in facts if f["field"] == "industry"), None), r)
    return {"summary": f"{outcome.title()} ({', '.join(f['rule_id'] for f in fired)})",
            "outcome": outcome, "rules_fired": fired, "question": question,
            "score": scores([{"state": f["state"], "material": f["material"]} for f in facts]),
            "guidelines_version": g["version"], "rates_version": r["version"], "industry_key": ikey}


def _question_text(q: dict) -> str:
    f = q["field"]
    if f == "headcount" and q.get("observed"):
        return (f"The submission says {q['claimed']} employees; public company data shows about {q['observed']}. "
                "Can you confirm the number of employees to cover?")
    if f == "office":
        return f"We could not confirm the {q['claimed']} office from public data. Can you confirm its address and staff?"
    if f == "industry":
        return f"Can you confirm the company's main line of business (submitted as {q['claimed']})?"
    return f"Can you confirm the {f.replace('_', ' ')} ({q['claimed']})?"
