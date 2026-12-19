"""Compare: five fact states with the rule that fired, confidence and the FActScore line."""

from __future__ import annotations

import json

from .. import ledger, rules
from ..config import settings
from ..math.claimscore import scores
from ..math.states import Obs, assign_state
from ..orchestrator import StepContext, step
from .verify import VERIFIABLE


@step("compare")
async def compare(ctx: StepContext) -> dict:
    g = rules.guidelines()
    claims = ctx.conn.execute("SELECT * FROM claims WHERE submission_id=?", (ctx.submission_id,)).fetchall()
    fact_rows, scored = [], []
    counts: dict[str, int] = {}
    for c in claims:
        if c["field"] not in VERIFIABLE:
            continue
        obs = [Obs(r["id"], r["source"], r["value"], r["fetched_at"], r["confidence"])
               for r in ctx.conn.execute("SELECT * FROM observations WHERE claim_id=?", (c["id"],)).fetchall()]
        state, rule, best = assign_state(
            c["field"], c["claimed_value"], obs, g["tolerance"], settings.freshness_days or g["freshness_days"],
            g["state_thresholds"]["min_confidence"], g["state_thresholds"]["weak_below"])
        fid = c["id"].replace(":c", ":f")
        fact_rows.append((fid, c["id"], state, rule, best.confidence if best else 0.0, best.id if best else None))
        scored.append({"state": state, "material": c["material"]})
        counts[state] = counts.get(state, 0) + 1
    s = scores(scored)

    def write(conn):
        conn.execute("DELETE FROM facts WHERE claim_id IN (SELECT id FROM claims WHERE submission_id=?)",
                     (ctx.submission_id,))
        for r in fact_rows:
            conn.execute("INSERT INTO facts(id, claim_id, state, rule, confidence, best_observation_id) "
                         "VALUES (?,?,?,?,?,?)", r)
            ledger.emit(conn, ctx.submission_id, "fact_state", "compare",
                        {"fact_id": r[0], "claim_id": r[1], "state": r[2], "rule": r[3]})

    ctx.write(write)
    return {"summary": f"Verified {s['verified']} of {s['total']} claims, materiality-weighted "
                       f"{s['materiality_weighted']:.2f}",
            "score": s, "states": counts, "facts": json.loads(json.dumps(
                [{"fact_id": r[0], "state": r[2], "rule": r[3]} for r in fact_rows]))}
