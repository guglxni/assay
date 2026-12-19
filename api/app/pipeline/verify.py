"""Verify: collect observations through bounded tools or the fixed fallback chain.

Never infers a value: a claim with no source gets no observation, and compare
marks it unverifiable. A broker statement is never an observation.
"""

from __future__ import annotations

import json
import math
import sqlite3
from dataclasses import replace
from typing import Any

from .. import rules
from ..adapters import crustdata
from ..agent_tools import Subject, structured
from ..math.confidence import confidence
from ..math.match import registrable
from ..orchestrator import StepContext, step
from . import agent, fallback
from .common import active_claims

VERIFIABLE = {"headcount", "office", "industry", "founded_year", "legal_name", "trading_name", "domain", "director"}


def _get(d: Any, path: str) -> Any:
    for part in path.split("."):
        if not isinstance(d, dict):
            return None
        d = d.get(part)
    return d


def _people(cd: dict) -> list[dict]:
    p = cd.get("people") or {}
    if not isinstance(p, dict):
        return []
    out = []
    for k in ("decision_makers", "founders", "cxos"):
        for x in p.get(k) or []:
            if isinstance(x, dict):
                out.append(x)
    return out


def _director_name(person: dict) -> str:
    profile = person.get("basic_profile")
    name = profile.get("name") if isinstance(profile, dict) else None
    name = name or person.get("name")
    if isinstance(name, str):
        return name
    return " ".join(v for k in ("first_name", "last_name") if isinstance(v := person.get(k), str))


def observe_crustdata(field: str, claimed: str, variants: list[str], cd: dict) -> tuple[str | None, str | None]:
    """Return (observed value, field path) from enriched company_data, or (None, None)."""
    bi = cd.get("basic_info") or {}
    bi = bi if isinstance(bi, dict) else {}
    if field == "headcount":
        v = _get(cd, "headcount.total")
        return (str(int(v)), "headcount.total") if type(v) in (int, float) and math.isfinite(v) and v >= 0 else (None, None)
    if field == "founded_year":
        v = bi.get("year_founded")
        if isinstance(v, str) and v[:4].isdigit():
            v = int(v[:4])
        return (str(v), "basic_info.year_founded") if type(v) is int else (None, None)
    if field in ("legal_name", "trading_name"):
        name = bi.get("name")
        return (name, "basic_info.name") if isinstance(name, str) and name else (None, None)
    if field == "domain":
        aliases = bi.get("all_domains")
        primary = bi.get("primary_domain")
        doms = [d for d in (aliases if isinstance(aliases, list) else []) if isinstance(d, str) and d]
        if registrable(claimed) in {registrable(d) for d in doms}:
            return claimed, "basic_info.all_domains"
        return (primary, "basic_info.primary_domain") if isinstance(primary, str) and primary else (None, None)
    if field == "industry":
        for path in ("taxonomy.professional_network_industry", "basic_info.industries", "taxonomy.categories"):
            v = _get(cd, path)
            if isinstance(v, list):
                v = v[0] if v else None
            if isinstance(v, str) and v:
                return v, path
        return None, None
    if field == "office":
        loc = cd.get("locations")
        if not isinstance(loc, dict):
            return None, None
        blob = json.dumps(loc).lower()
        for name in [claimed, *variants]:
            if isinstance(name, str) and name and name.lower() in blob:
                path = "locations.all_office_addresses" if name.lower() in json.dumps(
                    loc.get("all_office_addresses") or "").lower() else "locations.headquarters"
                return claimed, path
        return None, None  # absence from Crustdata's office list is not evidence against the office
    if field == "director":
        from rapidfuzz import fuzz

        for p in _people(cd):
            nm = _director_name(p)
            if nm and fuzz.token_set_ratio(nm.lower(), claimed.lower()) >= 90:
                return nm, "people.basic_profile.name"
        return None, None
    return None, None


async def _fixed_enrich(ctx: StepContext, company_id: int | None) -> tuple[dict | None, crustdata.CrustResult | None, str | None]:
    if not company_id:
        return None, None, None
    saved = agent.saved_enrichment(ctx)
    if saved is not None:
        if saved[2]:
            ctx.emit("source_error", {"source": "crustdata", "error": saved[2]})
        return saved
    try:
        data, _, result = await crustdata.enrich(company_id)
        return data, result, None
    except crustdata.CrustdataError as error:
        ctx.emit("source_error", {"source": "crustdata", "error": str(error)})
        return None, None, str(error)


async def _fixed_observations(ctx: StepContext, subject: Subject, data: dict | None,
                              result: crustdata.CrustResult | None) -> list[dict]:
    if data is not None and result is not None:
        observations = structured(subject, data, result).observations
        if observations:
            return observations
    return await fallback.observe(ctx, subject.field, subject.claimed, subject.name, subject.domain)


@step("verify")
async def verify(ctx: StepContext) -> dict:
    g = rules.guidelines()
    res_row = ctx.conn.execute("SELECT crustdata_company_id FROM resolutions WHERE submission_id=?",
                               (ctx.submission_id,)).fetchone()
    company_id = res_row["crustdata_company_id"] if res_row else None
    claims = active_claims(ctx.conn, ctx.submission_id)
    company_row = ctx.conn.execute("SELECT * FROM companies WHERE crustdata_company_id=?",
                                   (company_id,)).fetchone() if company_id else None
    revision = ctx.conn.execute("SELECT revision FROM submissions WHERE id=?", (ctx.submission_id,)).fetchone()[0]
    cfg = agent.configured(ctx)
    cd, enrich_res, crust_error = await _fixed_enrich(ctx, company_id) if cfg is None else (None, None, None)

    obs_rows: list[tuple] = []
    sources_used: dict[str, int] = {}
    hl = g["half_life_days"]
    domain = company_row["primary_domain"] if company_row else None
    name = company_row["name"] if company_row else None
    if not domain:
        d = next((c["claimed_value"] for c in claims if c["field"] == "domain"), None)
        domain = d
    if not name:
        name = next((c["claimed_value"] for c in claims if c["field"] in ("legal_name", "trading_name")), None)

    stops: dict[str, int] = {}
    for c in claims:
        if c["field"] not in VERIFIABLE:
            continue
        prov = json.loads(c["provenance_json"])
        subject = Subject(c["field"], c["claimed_value"], prov.get("variants") or [], name or "",
                          company_row["primary_domain"] if company_row else None, company_id)
        run = await agent.search(ctx, c["id"], subject, revision, cfg)
        observations = run.observations if run else await _fixed_observations(ctx, replace(subject, domain=domain),
                                                                               cd, enrich_res)
        stop = run.stop if run else "no_tools"
        stops[stop] = stops.get(stop, 0) + 1
        for o in observations:
            obs_rows.append((f"{c['id']}:o{len(obs_rows) + 1}", c["id"], o["source"], o["endpoint"],
                             o.get("field_path"), o["value"], o["fetched_at"], o["weight"],
                             confidence(o["weight"], o["fetched_at"], hl), o["snapshot_hash"],
                             o.get("support_quote"), o.get("url")))
            sources_used[o["source"]] = sources_used.get(o["source"], 0) + 1
        ctx.emit("observation_added", {"claim_id": c["id"], "field": c["field"],
                                       "found": bool(observations)})

    def write(conn: sqlite3.Connection) -> None:
        conn.execute("DELETE FROM observations WHERE claim_id IN (SELECT id FROM claims WHERE submission_id=?)",
                     (ctx.submission_id,))
        conn.executemany("INSERT INTO observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", obs_rows)

    ctx.write(write)
    return {"summary": f"{len(obs_rows)} observation(s) from {', '.join(sources_used) or 'no source'}",
            "observations": len(obs_rows), "sources": sources_used, "crustdata_error": crust_error,
            "enrich_from_cache": bool(enrich_res and enrich_res.from_cache),
            "enrich_served_stale": bool(enrich_res and enrich_res.served_stale),
            "company_id": company_id, "trace_stops": stops}
