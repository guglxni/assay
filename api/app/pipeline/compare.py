"""Compare: five fact states with the rule that fired, confidence and the FActScore line."""

from __future__ import annotations

import json
import sqlite3
from dataclasses import replace

from pydantic import BaseModel

from .. import ledger, rules
from ..config import settings
from ..math.claimscore import scores
from ..math.pricing import FactIn, price
from ..math.states import Obs, assign_state
from ..orchestrator import StepContext, step
from .common import active_claims
from .price import fact_inputs
from .verify import VERIFIABLE


def observation_state(field: str, claimed: str, observations: list[Obs], guidelines: dict) -> tuple[str, int, Obs | None]:
    thresholds = guidelines["state_thresholds"]
    return assign_state(field, claimed, observations, guidelines["tolerance"],
                        settings.freshness_days or guidelines["freshness_days"],
                        thresholds["min_confidence"], thresholds["weak_below"])


def claim_observations(conn: sqlite3.Connection, claim_id: str) -> list[Obs]:
    return [Obs(r["id"], r["source"], r["value"], r["fetched_at"], r["confidence"]) for r in conn.execute(
        "SELECT * FROM observations WHERE claim_id=? AND source!='watcher_test'", (claim_id,)
    )]


class WatchSuggestion(BaseModel):
    fact: dict
    old_state: str
    new_state: str
    old_premium: int
    new_premium: int
    delta_pct: float
    suggestion_text: str


def watch_suggestion(facts: list[dict], target: dict, observation: Obs, new_state: str,
                     old_premium: int, sum_insured: int, guidelines: dict) -> WatchSuggestion | None:
    # Price the scenario in which the updated exposure is confirmed.
    revised: list[FactIn] = [
        replace(fact, claimed=observation.value, observed=observation.value, state="verified", source=observation.source)
        if fact.fact_id == target["fact_id"] else fact for fact in fact_inputs(facts)
    ]
    new_premium = price(revised, sum_insured, rules.rates(), guidelines).premium_inr
    delta = new_premium - old_premium
    if abs(delta) * 100 <= 5 * old_premium:
        return None
    return WatchSuggestion(
        fact=target, old_state=target["state"], new_state=new_state, old_premium=old_premium, new_premium=new_premium,
        delta_pct=round(100 * delta / old_premium, 2),
        suggestion_text=f"Review the {target['field'].replace('_', ' ')} update to {observation.value}. "
                        f"If confirmed, the illustrative annual premium would be Rs {new_premium:,}.",
    )


@step("compare")
async def compare(ctx: StepContext) -> dict:
    g = rules.guidelines()
    claims = active_claims(ctx.conn, ctx.submission_id)
    fact_rows, scored = [], []
    counts: dict[str, int] = {}
    for c in claims:
        if c["field"] not in VERIFIABLE:
            continue
        obs = claim_observations(ctx.conn, c["id"])
        state, rule, best = observation_state(c["field"], c["claimed_value"], obs, g)
        fid = c["id"].replace(":c", ":f", 1)
        fact_rows.append((fid, c["id"], state, rule, best.confidence if best else 0.0, best.id if best else None))
        scored.append({"state": state, "material": c["material"]})
        counts[state] = counts.get(state, 0) + 1
    s = scores(scored)

    def write(conn: sqlite3.Connection) -> None:
        for r in fact_rows:
            conn.execute("INSERT INTO facts(id, claim_id, state, rule, confidence, best_observation_id) "
                         "VALUES (?,?,?,?,?,?) ON CONFLICT(claim_id) DO UPDATE SET state=excluded.state, "
                         "rule=excluded.rule, confidence=excluded.confidence, "
                         "best_observation_id=excluded.best_observation_id", r)
            ledger.emit(conn, ctx.submission_id, "fact_state", "compare",
                        {"fact_id": r[0], "claim_id": r[1], "state": r[2], "rule": r[3]})

    ctx.write(write)
    return {"summary": f"Verified {s['verified']} of {s['total']} claims, materiality-weighted "
                       f"{s['materiality_weighted']:.2f}",
            "score": s, "states": counts, "facts": json.loads(json.dumps(
                [{"fact_id": r[0], "state": r[2], "rule": r[3]} for r in fact_rows]))}
