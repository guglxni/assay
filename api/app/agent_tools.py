"""Read-only verification tools. The model chooses from bounded arguments."""

from __future__ import annotations

import asyncio
import ipaddress
import json
import re
import socket
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Literal
from urllib.parse import urlsplit, urlunsplit

import httpx
from pydantic import BaseModel, ConfigDict

from . import faults, prompts, rules
from .adapters import crustdata, llm
from .config import settings
from .math import match
from .orchestrator import StepContext
from .secrets import redact
from .util import now_iso, parse_iso, sha256_hex

if TYPE_CHECKING:
    from .pipeline.fallback import Judgment


class EmptyArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class SearchArgs(EmptyArgs):
    focus: Literal["claim", "company", "official"] = "claim"


class PageArgs(EmptyArgs):
    path: Literal["/", "/about", "/about-us", "/contact", "/contact-us", "/careers"] = "/"


@dataclass(frozen=True)
class Subject:
    field: str
    claimed: str
    variants: list[str]
    name: str
    domain: str | None
    company_id: int | None

    @property
    def host(self) -> str | None:
        domain = (self.domain or "").lower().removeprefix("https://").rstrip("/")
        if self.company_id and re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", domain):
            return domain
        return None


@dataclass
class ToolResult:
    observations: list[dict] = field(default_factory=list)
    credits: float | None = None
    url: str | None = None
    error: str | None = None
    summary: str | None = None
    from_cache: bool = False
    shared_enrichment: dict | None = None


@dataclass(frozen=True)
class Tool:
    description: str
    args: type[EmptyArgs] = EmptyArgs
    reserve: float = 0.0


# Allowance for one attempt at list prices. The runner reserves for all adapter attempts.
TOOLS = {
    "crustdata_identify": Tool("Look up identity at the resolved company domain.", reserve=0.2),
    "crustdata_enrich": Tool("Look up structured facts for the resolved company.", reserve=2.0),
    "crustdata_job_search": Tool("Check indexed employer firmographics attached to job listings.", reserve=0.03),
    "crustdata_web_search": Tool("Search public web results for the current claim.", SearchArgs, 2.0),
    "crustdata_web_fetch": Tool("Fetch a public page at the resolved company domain via Crustdata.", PageArgs, 1.0),
    "searxng_search": Tool("Search public web results via SearXNG.", SearchArgs),
    "crawl_page": Tool("Read a public page at the resolved company domain.", PageArgs),
    "gleif_lookup": Tool("Look up a legal name or registered office in GLEIF."),
}


def schemas(names: list[str]) -> list[dict]:
    return [
        {"type": "function", "function": {
            "name": name, "description": TOOLS[name].description,
            "parameters": TOOLS[name].args.model_json_schema(),
        }}
        for name in names
    ]


def available(subject: Subject, *, crust_enabled: bool) -> list[str]:
    from .pipeline import fallback

    names: list[str] = []
    if crust_enabled:
        if subject.company_id:
            names.append("crustdata_enrich")
            if subject.field in {"headcount", "industry", "founded_year"}:
                names.append("crustdata_job_search")
            if subject.host and subject.field in {"legal_name", "trading_name", "domain", "industry"}:
                names.append("crustdata_identify")
        if subject.field in fallback.WEB_FIELDS and subject.name:
            names.append("crustdata_web_search")
    if fallback.enabled.get():
        if subject.field in fallback.WEB_FIELDS and subject.name and settings.searxng_url:
            names.append("searxng_search")
        if subject.host and subject.field in fallback.WEB_FIELDS:
            names.append("crawl_page")
            if crust_enabled:
                names.append("crustdata_web_fetch")
        if subject.name and subject.field in fallback.GLEIF_FIELDS:
            names.append("gleif_lookup")
    return names


def structured(subject: Subject, data: dict, response: crustdata.CrustResult, path_prefix: str = "") -> ToolResult:
    from .pipeline.verify import observe_crustdata

    value, path = observe_crustdata(subject.field, subject.claimed, subject.variants, data)
    observations = [
        {"source": "crustdata", "endpoint": response.endpoint, "value": value, "fetched_at": response.fetched_at,
         "weight": rules.guidelines()["source_weights"]["crustdata"], "snapshot_hash": response.snapshot_hash,
         "field_path": path_prefix + path}
    ] if value is not None and path else []
    return ToolResult(observations, response.credits, from_cache=response.from_cache and not response.served_stale)


def _safe_url(value: str | None) -> str | None:
    if not isinstance(value, str) or len(value) > 1000:
        return None
    try:
        p = urlsplit(value)
    except ValueError:
        return None
    if p.scheme in {"https", "http"} and p.hostname and not p.username and not p.password and "\\" not in value:
        return urlunsplit((p.scheme, p.netloc, p.path, "", ""))
    return None


def _query(subject: Subject, args: SearchArgs) -> str:
    from .pipeline.fallback import _query as fixed_query

    name = redact(subject.name)[:180]
    claimed = redact(subject.claimed)[:180]
    query = fixed_query(subject.field, claimed, name)
    if args.focus == "company":
        return f'{query} company profile'
    if args.focus == "official" and subject.host:
        return f'{query} site:{redact(subject.host)}'
    return query


def _quoted_value(subject: Subject, judgment: Judgment) -> str | None:
    from .pipeline.fallback import _norm

    # SAFE can select a value only when that value is present in the quoted text.
    proposed = judgment.value or (subject.claimed if judgment.verdict == "supports" else "")
    if not proposed.strip():
        return None
    quote = _norm(judgment.quote)
    needle = _norm(proposed)
    if subject.field in {"headcount", "founded_year"}:
        needle = needle.replace(",", "")
        quote = quote.replace(",", "")
        if not needle.isdigit():
            return None
    if not re.search(rf"(?<!\w){re.escape(needle)}(?!\w)", quote):
        return None
    return needle if subject.field in {"headcount", "founded_year"} else proposed.strip()


async def _web_observation(ctx: StepContext, subject: Subject, text: str, url: str | None,
                           source: str, endpoint: str, snapshot: str, at: str, *, official: bool = False) -> list[dict]:
    from .pipeline import fallback

    name = match.clean_name(subject.name)
    if not official and (not name or not re.search(rf"(?<!\w){re.escape(name)}(?!\w)", match.clean_name(text))):
        return []
    safe_text = redact(text)[:6000]
    query = {"company": redact(subject.name), "claim": {"field": subject.field, "value": redact(subject.claimed)}}
    judgment, _ = await llm.complete_json(
        purpose="safe_judge", prompt_version=prompts.SAFE_VERSION, system=prompts.SAFE_JUDGE_SYSTEM,
        user=json.dumps(query) + "\n<<<PAGE\n" + safe_text + "\nPAGE>>>", schema=fallback.Judgment,
        submission_id=ctx.submission_id,
    )
    if judgment.verdict == "irrelevant" or not judgment.quote or fallback._norm(judgment.quote) not in fallback._norm(safe_text):
        return []
    value = _quoted_value(subject, judgment)
    if not value:
        return []
    obs = fallback._obs(source, endpoint, value, safe_text, "company_site" if official else "web_safe",
                        judgment.quote, url, "page text" if official else "results", at)
    return [{**obs, "snapshot_hash": snapshot}]


async def _search_observations(ctx: StepContext, subject: Subject, items: list[dict], source: str,
                               endpoint: str, snapshot: str, at: str) -> list[dict]:
    for item in items[:3]:
        result = await _web_observation(ctx, subject, item["text"], _safe_url(item["url"]),
                                        source, endpoint, snapshot, at)
        if result:
            return result
    return []


async def _crust_identify(subject: Subject) -> ToolResult:
    matches, response = await crustdata.identify(domains=[subject.host])
    for envelope in matches:
        for candidate in envelope.matches:
            company = candidate.company_data
            basic = company.get("basic_info") or {}
            cid = company.get("crustdata_company_id") or basic.get("crustdata_company_id")
            if cid == subject.company_id and candidate.confidence_score >= 0.9:
                return structured(subject, company, response, "matches.company_data.")
    return ToolResult(credits=response.credits, from_cache=response.from_cache and not response.served_stale)


async def _crust_jobs(subject: Subject) -> ToolResult:
    response = await crustdata.call("/job/search", {
        "filters": {"field": "company.basic_info.company_id", "type": "=", "value": subject.company_id},
        "fields": ["metadata.date_updated", "company.basic_info.crustdata_company_id",
                   "company.basic_info.year_founded", "company.basic_info.industries", "company.headcount.total"],
        "limit": 1,
    })
    rows = response.data.get("job_listings", [])
    for row in rows:
        company = row.get("company") or {}
        updated = (row.get("metadata") or {}).get("date_updated")
        if (company.get("basic_info") or {}).get("crustdata_company_id") != subject.company_id or not updated:
            continue
        if parse_iso(updated).tzinfo is None:
            continue
        result = structured(subject, company, response, "job_listings.company.")
        for obs in result.observations:
            obs["fetched_at"] = min(parse_iso(updated), parse_iso(response.fetched_at)).isoformat()
        return result
    return ToolResult(credits=response.credits, from_cache=response.from_cache and not response.served_stale)


async def _crust_search(ctx: StepContext, subject: Subject, args: SearchArgs) -> ToolResult:
    from .pipeline.fallback import _results

    response = await crustdata.web_search(_query(subject, args))
    if isinstance(response.data, dict) and response.data.get("success") is False:
        return ToolResult(credits=response.credits, error="Crustdata web search returned a failure.",
                          from_cache=response.from_cache and not response.served_stale)
    output = ToolResult(credits=response.credits, from_cache=response.from_cache and not response.served_stale)
    try:
        output.observations = await _search_observations(ctx, subject, _results(response.data), "crustdata_web",
                                                        response.endpoint, response.snapshot_hash, response.fetched_at)
    except llm.LLMError:
        output.error = "The evidence judgment model was unavailable."
    return output


async def _searxng(ctx: StepContext, subject: Subject, args: SearchArgs) -> ToolResult:
    from .pipeline.fallback import UA, _results

    if faults.active("searxng_down"):
        return ToolResult(error="SearXNG is unavailable.")
    async with httpx.AsyncClient(timeout=8, headers=UA) as client:
        response = await client.get(f"{settings.searxng_url.rstrip('/')}/search",
                                    params={"q": _query(subject, args), "format": "json"})
        response.raise_for_status()
    observations = await _search_observations(ctx, subject, _results(response.json()), "searxng", "/search",
                                              sha256_hex(response.content), now_iso())
    return ToolResult(observations)


async def _public_ip(host: str) -> str:
    records = await asyncio.get_running_loop().getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    addresses = [ipaddress.ip_address(record[4][0]) for record in records]
    if not addresses or any(not ip.is_global or ip.is_multicast or getattr(ip, "is_site_local", False) for ip in addresses):
        raise ValueError("Company domain must resolve to public addresses")
    return str(addresses[0])


async def _crawl(host: str, path: str, ip: str) -> str:
    from .pipeline.fallback import UA

    address = f"[{ip}]" if ":" in ip else ip
    # Connect to the checked IP while preserving TLS verification for the company host.
    async with httpx.AsyncClient(timeout=6, trust_env=False, headers=UA) as client:
        async with client.stream("GET", f"https://{address}{path}", headers={"host": host},
                                 extensions={"sni_hostname": host}) as response:
            response.raise_for_status()
            if "html" not in response.headers.get("content-type", ""):
                return ""
            body = bytearray()
            async for chunk in response.aiter_bytes(chunk_size=16_384):
                body.extend(chunk)
                if len(body) >= 128_000:
                    break
    return bytes(body[:128_000]).decode("utf-8", errors="replace")


async def _page(ctx: StepContext, subject: Subject, args: PageArgs, *, via_crustdata: bool) -> ToolResult:
    from .pipeline.fallback import _html_text

    host = subject.host
    if host is None:
        return ToolResult(error="A resolved company domain is required.")
    url = f"https://{host}{args.path}"
    ip = await _public_ip(host)
    from_cache = False
    if via_crustdata:
        result = await crustdata.call("/web/enrich/live", {"urls": [url]})
        from_cache = result.from_cache and not result.served_stale
        page = next((r for r in result.data if r.get("url") == url and r.get("success") is True), None)
        if page is None:
            return ToolResult(credits=result.credits, url=url, error="Crustdata could not fetch the company page.",
                              from_cache=from_cache)
        raw = page.get("content") or ""
        endpoint, snapshot, at, credits = result.endpoint, result.snapshot_hash, result.fetched_at, result.credits
    else:
        raw = await _crawl(host, args.path, ip)
        endpoint, snapshot, at, credits = url, sha256_hex(raw), now_iso(), None
    text = _html_text(raw[:128_000])
    output = ToolResult(credits=credits, url=url, from_cache=from_cache)
    try:
        output.observations = await _web_observation(ctx, subject, text, url, "company_site", endpoint, snapshot, at,
                                                    official=True)
    except llm.LLMError:
        output.error = "The evidence judgment model was unavailable."
    return output


async def execute(ctx: StepContext, subject: Subject, name: str, args: EmptyArgs) -> ToolResult:
    if name == "crustdata_identify":
        return await _crust_identify(subject)
    if name == "crustdata_job_search":
        return await _crust_jobs(subject)
    if name == "crustdata_web_search" and isinstance(args, SearchArgs):
        return await _crust_search(ctx, subject, args)
    if name == "searxng_search" and isinstance(args, SearchArgs):
        return await _searxng(ctx, subject, args)
    if name in {"crawl_page", "crustdata_web_fetch"} and isinstance(args, PageArgs):
        return await _page(ctx, subject, args, via_crustdata=name == "crustdata_web_fetch")
    if name == "gleif_lookup":
        from .pipeline.fallback import gleif

        observations = await gleif(ctx, subject.field, subject.claimed, redact(subject.name))
        return ToolResult(observations, summary=None if observations else "No usable GLEIF record was available.")
    raise ValueError("Unsupported tool")
