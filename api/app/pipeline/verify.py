"""Verify: observations per claim from Crustdata Enrich, then the fallback chain.

Never infers a value: a claim with no source gets no observation, and compare
marks it unverifiable. A broker statement is never an observation.
"""

from __future__ import annotations

import json
from typing import Any

from .. import rules
from ..adapters import crustdata
from ..math.confidence import confidence
from ..math.match import registrable
from ..orchestrator import StepContext, step
from . import fallback

VERIFIABLE = {"headcount", "office", "industry", "founded_year", "legal_name", "trading_name", "domain", "director"}


def _get(d: Any, path: str) -> Any:
    for part in path.split("."):
        if not isinstance(d, dict):
            return None
        d = d.get(part)
    return d


def _people(cd: dict) -> list[dict]:
    p = cd.get("people") or {}
    out = []
    for k in ("decision_makers", "founders", "cxos"):
        for x in p.get(k) or []:
            if isinstance(x, dict):
                out.append(x)
    return out


def observe_crustdata(field: str, claimed: str, variants: list[str], cd: dict) -> tuple[str | None, str | None]:
    """Return (observed value, field path) from enriched company_data, or (None, None)."""
    bi = cd.get("basic_info") or {}
    if field == "headcount":
        v = _get(cd, "headcount.total")
        return (str(int(v)), "headcount.total") if isinstance(v, int | float) else (None, None)
    if field == "founded_year":
        v = bi.get("year_founded")
        if isinstance(v, str) and v[:4].isdigit():
            v = int(v[:4])
        return (str(v), "basic_info.year_founded") if isinstance(v, int) else (None, None)
    if field in ("legal_name", "trading_name"):
        return (bi.get("name"), "basic_info.name") if bi.get("name") else (None, None)
    if field == "domain":
        doms = [d for d in (bi.get("all_domains") or []) + [bi.get("primary_domain")] if d]
        if registrable(claimed) in {registrable(d) for d in doms}:
            return claimed, "basic_info.all_domains"
        return (bi.get("primary_domain"), "basic_info.primary_domain") if bi.get("primary_domain") else (None, None)
    if field == "industry":
        tx = cd.get("taxonomy") or {}
        v = tx.get("professional_network_industry") or (bi.get("industries") or [None])[0] or \
            (tx.get("categories") or [None])[0]
        return (str(v), "taxonomy.professional_network_industry") if v else (None, None)
    if field == "office":
        loc = cd.get("locations") or {}
        blob = json.dumps(loc).lower()
        for name in [claimed, *variants]:
            if name and name.lower() in blob:
                path = "locations.all_office_addresses" if name.lower() in json.dumps(
                    loc.get("all_office_addresses") or "").lower() else "locations.headquarters"
                return claimed, path
        return None, None  # absence from Crustdata's office list is not evidence against the office
    if field == "director":
        from rapidfuzz import fuzz

        for p in _people(cd):
            nm = (p.get("basic_profile") or {}).get("name") or p.get("name") or " ".join(
                filter(None, [p.get("first_name"), p.get("last_name")]))
            if nm and fuzz.token_set_ratio(nm.lower(), claimed.lower()) >= 90:
                return nm, "people.basic_profile.name"
        return None, None
    return None, None


@step("verify")
async def verify(ctx: StepContext) -> dict:
    g = rules.guidelines()
    res_row = ctx.conn.execute("SELECT crustdata_company_id FROM resolutions WHERE submission_id=?",
                               (ctx.submission_id,)).fetchone()
    company_id = res_row["crustdata_company_id"] if res_row else None
    claims = ctx.conn.execute("SELECT * FROM claims WHERE submission_id=?", (ctx.submission_id,)).fetchall()
    company_row = ctx.conn.execute("SELECT * FROM companies WHERE crustdata_company_id=?",
                                   (company_id,)).fetchone() if company_id else None
    cd, enrich_res, crust_error = None, None, None
    if company_id:
        try:
            cd, _, enrich_res = await crustdata.enrich(company_id)
        except crustdata.CrustdataError as e:
            crust_error = str(e)
            ctx.emit("source_error", {"source": "crustdata", "error": crust_error})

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

    for c in claims:
        if c["field"] not in VERIFIABLE:
            continue
        prov = json.loads(c["provenance_json"])
        found = False
        if cd is not None and enrich_res is not None:
            value, path = observe_crustdata(c["field"], c["claimed_value"], prov.get("variants") or [], cd)
            if value is not None:
                as_of = enrich_res.fetched_at
                if enrich_res.served_stale:
                    as_of = enrich_res.fetched_at  # cached copy: its own fetch time drives staleness
                w = g["source_weights"]["crustdata"]
                obs_rows.append((f"{c['id']}:o{len(obs_rows) + 1}", c["id"], "crustdata", "/company/enrich", path,
                                 value, as_of, w, confidence(w, as_of, hl), enrich_res.snapshot_hash, None, None))
                sources_used["crustdata"] = sources_used.get("crustdata", 0) + 1
                found = True
        if not found:
            for o in await fallback.observe(ctx, c["field"], c["claimed_value"], name, domain):
                obs_rows.append((f"{c['id']}:o{len(obs_rows) + 1}", c["id"], o["source"], o["endpoint"],
                                 o.get("field_path"), o["value"], o["fetched_at"], o["weight"],
                                 confidence(o["weight"], o["fetched_at"], hl), o["snapshot_hash"],
                                 o.get("support_quote"), o.get("url")))
                sources_used[o["source"]] = sources_used.get(o["source"], 0) + 1
        ctx.emit("observation_added", {"claim_id": c["id"], "field": c["field"],
                                       "found": any(r[1] == c["id"] for r in obs_rows)})

    def write(conn):
        conn.execute("DELETE FROM observations WHERE claim_id IN (SELECT id FROM claims WHERE submission_id=?)",
                     (ctx.submission_id,))
        conn.executemany("INSERT INTO observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", obs_rows)

    ctx.write(write)
    return {"summary": f"{len(obs_rows)} observation(s) from {', '.join(sources_used) or 'no source'}",
            "observations": len(obs_rows), "sources": sources_used, "crustdata_error": crust_error,
            "enrich_from_cache": bool(enrich_res and enrich_res.from_cache),
            "enrich_served_stale": bool(enrich_res and enrich_res.served_stale),
            "company_id": company_id}
