"""Resolve: applicant -> exactly one Crustdata company, or unresolved, with a merge log."""

from __future__ import annotations

import json

from pydantic import BaseModel

from .. import prompts
from ..adapters import crustdata, llm
from ..math import match
from ..orchestrator import StepContext, StepFailed, step


class TieBreak(BaseModel):
    choice: str
    explanation: str


def _claims(ctx: StepContext) -> dict[str, list[str]]:
    rows = ctx.conn.execute("SELECT field, claimed_value FROM claims WHERE submission_id=?",
                            (ctx.submission_id,)).fetchall()
    out: dict[str, list[str]] = {}
    for r in rows:
        out.setdefault(r["field"], []).append(r["claimed_value"])
    return out


def _cand(m: crustdata.Match) -> dict:
    cd = m.company_data
    bi = cd.get("basic_info") or {}
    loc = cd.get("locations") or {}
    return {"id": cd.get("crustdata_company_id") or bi.get("crustdata_company_id"), "name": bi.get("name") or "",
            "primary_domain": bi.get("primary_domain"), "domains": bi.get("all_domains") or [bi.get("primary_domain")],
            "employee_count_range": bi.get("employee_count_range"),
            "locations": json.dumps(loc) if loc else "", "confidence_score": m.confidence_score, "basic": bi}


@step("resolve")
async def resolve(ctx: StepContext) -> dict:
    c = _claims(ctx)
    name = (c.get("legal_name") or c.get("trading_name") or [None])[0]
    domain = (c.get("domain") or [None])[0]
    city = next((o for o in c.get("office", []) if o.lower() == "pune"), None) or (c.get("office") or [None])[0]
    log: list[dict] = []
    errors: list[str] = []
    domain_cands: list[dict] = []
    name_cands: list[dict] = []

    if domain:
        try:
            env, res = await crustdata.identify(domains=[domain])
            domain_cands = [_cand(m) for e in env for m in e.matches]
            log.append({"lookup": "domain", "value": domain, "matches": len(domain_cands),
                        "snapshot_hash": res.snapshot_hash, "from_cache": res.from_cache})
        except crustdata.CrustdataError as e:
            errors.append(str(e))
    if name:
        try:
            env, res = await crustdata.identify(names=[name], exact_match=True)
            name_cands = [_cand(m) for e in env for m in e.matches]
            if not name_cands:
                env, res = await crustdata.identify(names=[name], exact_match=False)
                name_cands = [_cand(m) for e in env for m in e.matches]
            log.append({"lookup": "name", "value": name, "matches": len(name_cands),
                        "snapshot_hash": res.snapshot_hash, "from_cache": res.from_cache})
        except crustdata.CrustdataError as e:
            errors.append(str(e))

    if not name and not domain:
        raise StepFailed("The submission names no company and no domain, so there is nothing to resolve")

    chosen, method, conf = None, "unresolved", 0.0
    # 1. direct accept on a confident domain match
    top = domain_cands[0] if domain_cands else None
    if top and top["confidence_score"] >= 0.9 and match.registrable(top["primary_domain"]) == match.registrable(domain):
        chosen, method, conf = top, "identify_domain", top["confidence_score"]
        for nc in name_cands[:3]:
            if nc["id"] != top["id"] and match.name_sim(name or "", nc["name"]) >= 0.9:
                log.append({"merge": "name lookup pointed to another record", "kept": top["id"],
                            "other": nc["id"], "other_name": nc["name"], "reason": "domain match is stronger"})
            elif nc["id"] == top["id"]:
                log.append({"merge": "name and domain agree", "names": sorted({name, top["name"]}),
                            "company_id": top["id"]})
    else:
        # 2. score every candidate
        pool = {x["id"]: x for x in domain_cands + name_cands if x["id"] is not None}
        scored = []
        for cand in pool.values():
            s = match.score(name or "", domain, city, cand["name"], cand["domains"], cand["locations"])
            scored.append({**s, "cand": cand})
        scored.sort(key=lambda s: s["score"], reverse=True)
        log.append({"scored": [{"id": s["cand"]["id"], "name": s["cand"]["name"], "score": s["score"],
                                "name_sim": s["name_sim"], "domain_match": s["domain_match"],
                                "location_match": s["location_match"]} for s in scored[:5]]})
        if scored and scored[0]["score"] >= 0.6:
            gap = scored[0]["score"] - (scored[1]["score"] if len(scored) > 1 else 0)
            if scored[0]["score"] >= 0.8 and gap >= 0.15:
                chosen, method, conf = scored[0]["cand"], "scored", scored[0]["score"]
            elif len(scored) > 1 and gap < 0.15:
                a, b = scored[0]["cand"], scored[1]["cand"]
                try:
                    tb, meta = await llm.complete_json(
                        purpose="tiebreak", prompt_version=prompts.TIEBREAK_VERSION, system=prompts.TIEBREAK_SYSTEM,
                        user=json.dumps({"applicant": {"name": name, "domain": domain, "city": city},
                                         "candidates": [{"id": str(x["id"]), "name": x["name"],
                                                         "domain": x["primary_domain"],
                                                         "size": x["employee_count_range"]} for x in (a, b)]}),
                        schema=TieBreak, submission_id=ctx.submission_id)
                    pick = next((x for x in (a, b) if str(x["id"]) == tb.choice), None)
                    log.append({"llm_tiebreak": tb.model_dump(), "llm": meta.as_dict()})
                    if pick:
                        chosen, method, conf = pick, "llm_tiebreak", scored[0]["score"]
                except llm.LLMError as e:
                    log.append({"llm_tiebreak_failed": str(e)})
            else:
                chosen, method, conf = scored[0]["cand"], "scored", scored[0]["score"]

    company_id = chosen["id"] if chosen else None
    reason = None
    if not chosen:
        reason = ("Crustdata unavailable: " + "; ".join(errors)) if errors and not (domain_cands or name_cands) \
            else "No Crustdata candidate reached a score of 0.6"

    def write(conn):
        if chosen:
            conn.execute("INSERT OR REPLACE INTO companies VALUES (?,?,?,?,datetime('now'))",
                         (company_id, chosen["name"], chosen["primary_domain"], json.dumps(chosen["basic"])))
        conn.execute("INSERT OR REPLACE INTO resolutions VALUES (?,?,?,?,?)",
                     (ctx.submission_id, company_id, method, conf, json.dumps(log)))

    ctx.write(write)
    return {"summary": (f"Resolved to {chosen['name']} ({method}, {conf:.2f})" if chosen else f"Unresolved: {reason}"),
            "company_id": company_id, "method": method, "confidence": conf, "errors": errors,
            "reason": reason, "applicant": {"name": name, "domain": domain, "city": city}}

