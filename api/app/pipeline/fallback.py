"""Fallback chain (docs/ARCHITECTURE.md): Crustdata web search, SearXNG, company site, GLEIF.

Runs only for a claim Crustdata Enrich could not answer. The first source that
yields support wins. Web results are judged SAFE-style by the LLM, and a
judgment is kept only if its quoted sentence is found verbatim in the text we
fetched. An empty result means "unverifiable"; nothing is ever guessed.
"""

from __future__ import annotations

import html
import json
import logging
import re
from contextvars import ContextVar
from typing import Literal

import httpx
from pydantic import BaseModel

from .. import faults, prompts, rules
from ..adapters import crustdata, llm
from ..config import settings
from ..orchestrator import StepContext
from ..util import canonical_json, now_iso, sha256_hex

log = logging.getLogger("assay.fallback")
enabled: ContextVar[bool] = ContextVar("fallback_enabled", default=True)
WEB_FIELDS = {"headcount", "office", "founded_year", "industry", "director"}
GLEIF_FIELDS = {"legal_name", "office"}
UA = {"user-agent": "AssayBot/0.1 (underwriting verification demo)"}


class Judgment(BaseModel):
    verdict: Literal["supports", "refutes", "irrelevant"]
    quote: str = ""
    value: str = ""


def _query(field: str, claimed: str, name: str) -> str:
    return {
        "headcount": f'"{name}" number of employees',
        "office": f'"{name}" office {claimed}',
        "founded_year": f'"{name}" founded',
        "industry": f'"{name}" company',
        "director": f'"{name}" {claimed} director',
    }.get(field, f'"{name}" {claimed}')


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip().lower()


async def _judge(ctx: StepContext, field: str, claimed: str, name: str, text: str) -> Judgment | None:
    try:
        j, _ = await llm.complete_json(
            purpose="safe_judge", prompt_version=prompts.SAFE_VERSION, system=prompts.SAFE_JUDGE_SYSTEM,
            user=json.dumps({"company": name, "claim": {"field": field, "value": claimed}})
            + "\n<<<PAGE\n" + text[:6000] + "\nPAGE>>>",
            schema=Judgment, submission_id=ctx.submission_id)
    except llm.LLMError as e:
        log.info("SAFE judge unavailable: %s", e)
        return None
    if j.verdict == "irrelevant" or not j.quote or _norm(j.quote) not in _norm(text):
        return None  # a quote we cannot find verbatim is discarded
    return j


def _obs(source: str, endpoint: str, value: str, raw: str, weight_key: str, quote: str | None = None,
         url: str | None = None, field_path: str | None = None, fetched_at: str | None = None) -> dict:
    return {"source": source, "endpoint": endpoint, "value": value, "fetched_at": fetched_at or now_iso(),
            "weight": rules.guidelines()["source_weights"][weight_key], "snapshot_hash": sha256_hex(raw),
            "support_quote": quote, "url": url, "field_path": field_path}


def _web_value(field: str, claimed: str, j: Judgment) -> str:
    if j.verdict == "supports":
        return claimed if field in ("office", "industry", "director") else (j.value or claimed)
    return j.value or f"not {claimed}"


def _results(data) -> list[dict]:
    """Normalise web search results from Crustdata or SearXNG to [{title, url, text}]."""
    items = data.get("results") if isinstance(data, dict) else data
    if isinstance(data, dict) and not items:
        items = data.get("web") or data.get("data") or []
    out = []
    for r in items or []:
        if isinstance(r, dict):
            text = " ".join(str(r.get(k) or "") for k in ("title", "snippet", "content", "description", "text"))
            out.append({"title": r.get("title"), "url": r.get("url") or r.get("link"), "text": html.unescape(text)})
    return out


async def crustdata_web(ctx, field, claimed, name) -> list[dict]:
    if not settings.crustdata_api_key and crustdata.transport_override.get() is None:
        return []
    try:
        res = await crustdata.web_search(_query(field, claimed, name))
    except crustdata.CrustdataError as e:
        ctx.emit("source_error", {"source": "crustdata_web", "error": str(e)})
        return []
    for r in _results(res.data)[:5]:
        j = await _judge(ctx, field, claimed, name, r["text"])
        if j:
            return [_obs("crustdata_web", "/web/search/live", _web_value(field, claimed, j), canonical_json(res.data),
                         "web_safe", j.quote, r["url"], fetched_at=res.fetched_at)]
    return []


async def searxng(ctx, field, claimed, name) -> list[dict]:
    if not settings.searxng_url or faults.active("searxng_down"):
        return []
    try:
        async with httpx.AsyncClient(timeout=8, headers=UA) as c:
            r = await c.get(f"{settings.searxng_url.rstrip('/')}/search",
                            params={"q": _query(field, claimed, name), "format": "json"})
        r.raise_for_status()
        data = r.json()
    except (httpx.HTTPError, ValueError) as e:
        ctx.emit("source_error", {"source": "searxng", "error": type(e).__name__})
        return []
    for item in _results(data)[:5]:
        j = await _judge(ctx, field, claimed, name, item["text"])
        if j:
            return [_obs("searxng", "/search", _web_value(field, claimed, j), r.text, "web_safe", j.quote,
                         item["url"])]
    return []


def _html_text(s: str) -> str:
    s = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def _sentence(text: str, i: int, j: int) -> str:
    start = max(text.rfind(". ", 0, i) + 2, 0)
    end = text.find(". ", j)
    return text[start:end + 1 if end > 0 else min(len(text), j + 160)].strip()


async def company_site(ctx, field, claimed, domain) -> list[dict]:
    if not domain or field not in ("office", "founded_year", "headcount"):
        return []
    pages: dict[str, str] = {}
    async with httpx.AsyncClient(timeout=6, follow_redirects=True, headers=UA) as c:
        for path in ("", "/about", "/about-us", "/contact", "/contact-us", "/careers"):
            url = f"https://{domain}{path}"
            try:
                r = await c.get(url)
                if r.status_code == 200 and "html" in r.headers.get("content-type", ""):
                    pages[url] = _html_text(r.text)[:50000]
            except httpx.HTTPError:
                continue
    for url, text in pages.items():
        low = text.lower()
        if field == "office":
            i = low.find(claimed.lower())
            if i >= 0:
                q = _sentence(text, i, i + len(claimed))
                return [_obs("company_site", url, claimed, text, "company_site", q, url, "page text")]
        if field == "founded_year":
            m = re.search(r"(founded|established|since|incorporated)\D{0,20}((19|20)\d{2})", text, re.I)
            if m:
                return [_obs("company_site", url, m.group(2), text, "company_site",
                             _sentence(text, m.start(), m.end()), url, "page text")]
        if field == "headcount":
            m = re.search(r"(\d[\d,]{1,6})\+?\s+(employees|people|team members|professionals)", text, re.I)
            if m:
                return [_obs("company_site", url, m.group(1).replace(",", ""), text, "company_site",
                             _sentence(text, m.start(), m.end()), url, "page text")]
    return []


async def gleif(ctx, field, claimed, name) -> list[dict]:
    if field not in GLEIF_FIELDS or not name:
        return []
    url = "https://api.gleif.org/api/v1/lei-records"
    try:
        async with httpx.AsyncClient(timeout=8, headers=UA) as c:
            r = await c.get(url, params={"filter[fulltext]": name, "page[size]": 3})
        r.raise_for_status()
        data = r.json().get("data") or []
    except (httpx.HTTPError, ValueError):
        return []
    from ..math.match import name_sim

    for rec in data:
        ent = rec.get("attributes", {}).get("entity", {})
        legal = (ent.get("legalName") or {}).get("name") or ""
        if name_sim(name, legal) < 0.9:
            continue
        lei = rec.get("id")
        updated = rec.get("attributes", {}).get("registration", {}).get("lastUpdateDate") or now_iso()
        if field == "legal_name":
            return [_obs("gleif", f"{url}/{lei}", legal, r.text, "gleif", f"legalName: {legal}",
                         f"https://search.gleif.org/#/record/{lei}", "entity.legalName.name", updated)]
        city = (ent.get("legalAddress") or {}).get("city") or ""
        hq = (ent.get("headquartersAddress") or {}).get("city") or ""
        for c_ in (city, hq):
            if c_ and c_.lower() == claimed.lower():
                return [_obs("gleif", f"{url}/{lei}", claimed, r.text, "gleif", f"address city: {c_}",
                             f"https://search.gleif.org/#/record/{lei}", "entity.legalAddress.city", updated)]
    return []


async def observe(ctx: StepContext, field: str, claimed: str, name: str | None, domain: str | None) -> list[dict]:
    if not enabled.get() or settings.offline:
        return []
    name = name or ""
    chain = []
    if field in WEB_FIELDS and name:
        chain += [crustdata_web, searxng]
    for fn in chain:
        out = await fn(ctx, field, claimed, name)
        if out:
            return out
    out = await company_site(ctx, field, claimed, domain)
    if out:
        return out
    return await gleif(ctx, field, claimed, name)
