"""Crustdata REST adapter: retries, cache, credits log, snapshot hashes, faults.

Response shapes follow docs.crustdata.com (API version 2025-11-01): identify
and enrich both return a top-level array of
  {matched_on, match_type, matches: [{confidence_score, company_data}]}.
"""

from __future__ import annotations

import json
import logging
import random
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from pydantic import BaseModel, ValidationError
from tenacity import AsyncRetrying, retry_if_exception, stop_after_attempt

from .. import faults, ledger
from ..config import settings
from ..secrets import redact
from ..util import canonical_json, now_iso, parse_iso, sha256_hex

log = logging.getLogger("assay.crustdata")
BASE = "https://api.crustdata.com"
API_VERSION = "2025-11-01"
CACHE_FRESH = timedelta(hours=24)
ENRICH_FIELDS = ["basic_info", "headcount", "locations", "taxonomy", "people", "news"]


class CrustdataError(Exception):
    def __init__(self, status: int | None, message: str, retryable: bool = False, reset: float | None = None):
        super().__init__(redact(message))
        self.status, self.retryable, self.reset = status, retryable, reset


class Match(BaseModel):
    confidence_score: float
    company_data: dict[str, Any]


class MatchEnvelope(BaseModel):
    matched_on: str | int | None = None
    match_type: str | None = None
    matches: list[Match]


@dataclass
class CrustResult:
    endpoint: str
    data: Any
    snapshot_hash: str
    fetched_at: str
    from_cache: bool
    credits: float | None
    served_stale: bool = False  # cache served because the live call failed


def _cache_key(endpoint: str, body: dict) -> str:
    return f"{endpoint}:{canonical_json(body)}"


def _cache_get(key: str) -> dict | None:
    row = ledger.db().execute("SELECT * FROM cache WHERE key=?", (key,)).fetchone()
    return dict(row) if row else None


def _cache_put(key: str, raw: str, credits: float | None) -> str:
    at = now_iso()
    with ledger.tx():
        ledger.db().execute(
            "INSERT OR REPLACE INTO cache(key, response_json, fetched_at, credits_used) VALUES (?,?,?,?)",
            (key, raw, at, credits),
        )
    return at


def _log_credits(endpoint: str, credits: float | None, status: int | None) -> None:
    with ledger.tx():
        ledger.db().execute("INSERT INTO credit_log(at, endpoint, credits, status) VALUES (?,?,?,?)",
                            (now_iso(), endpoint, credits, status))


def _headers() -> dict[str, str]:
    return {
        "authorization": f"Bearer {settings.crustdata_api_key}",
        "x-api-version": API_VERSION,
        "content-type": "application/json",
        "accept": "application/json",
    }


_fault_429_served: set[str] = set()
# Chaos runner: a fixture transport (endpoint, body) -> (status, text, headers) instead of the network.
transport_override: ContextVar = ContextVar("crustdata_transport", default=None)


async def _send(method: str, endpoint: str, body: dict | None) -> tuple[int, str, httpx.Headers]:
    if faults.active("crustdata_timeout"):
        raise httpx.ReadTimeout("injected timeout")
    if faults.active("crustdata_429") and endpoint not in _fault_429_served:
        _fault_429_served.add(endpoint)
        return 429, '{"error":{"type":"rate_limited"}}', httpx.Headers({"x-ratelimit-reset": "2"})
    if faults.active("crustdata_402"):
        return 402, '{"error":{"type":"insufficient_credits"}}', httpx.Headers()
    if faults.active("crustdata_nonsense"):
        return 200, '[{"matched_on": 7, "matches": "lots"}', httpx.Headers({"x-credits-used": "0"})
    fixture = transport_override.get()
    if fixture is not None:
        return fixture(endpoint, body)
    if not settings.crustdata_api_key:
        raise CrustdataError(None, "CRUSTDATA_API_KEY is not set")
    async with httpx.AsyncClient(base_url=BASE, timeout=10.0) as client:
        r = await client.request(method, endpoint, headers=_headers(), json=body)
        return r.status_code, r.text, r.headers


def _is_retryable(e: BaseException) -> bool:
    if isinstance(e, CrustdataError):
        return e.retryable
    return isinstance(e, httpx.TimeoutException | httpx.TransportError)


def _wait(retry_state) -> float:
    e = retry_state.outcome.exception()
    if isinstance(e, CrustdataError) and e.reset is not None:
        return min(e.reset, 10.0)  # honour x-ratelimit-reset
    base = 0.5 * (2 ** (retry_state.attempt_number - 1))
    return min(base, 4.0) * (0.5 + random.random())  # jittered exponential


async def _live(method: str, endpoint: str, body: dict | None) -> tuple[str, float | None]:
    async for attempt in AsyncRetrying(
        stop=stop_after_attempt(4), wait=_wait, retry=retry_if_exception(_is_retryable), reraise=True
    ):
        with attempt:
            status, text, headers = await _send(method, endpoint, body)
            credits = float(headers["x-credits-used"]) if headers.get("x-credits-used") else None
            _log_credits(endpoint, credits, status)
            if status == 429:
                reset = float(headers.get("x-ratelimit-reset") or 2)
                raise CrustdataError(429, "Crustdata rate limited (429)", retryable=True, reset=reset)
            if status in (401, 402, 403):
                msg = {401: "Crustdata rejected the API key (401)",
                       402: "Crustdata credits exhausted (402)",
                       403: "Crustdata endpoint not allowed for this key (403)"}[status]
                raise CrustdataError(status, msg)
            if status == 404:
                return "[]", credits  # spec allows 404 for no match; treat as empty
            if status >= 500:
                raise CrustdataError(status, f"Crustdata server error ({status})", retryable=True)
            if status >= 400:
                raise CrustdataError(status, f"Crustdata request rejected ({status}): {text[:200]}")
            return text, credits
    raise AssertionError("unreachable")


async def call(endpoint: str, body: dict | None = None, method: str = "POST", use_cache: bool = True) -> CrustResult:
    key = _cache_key(endpoint, body or {})
    cached = _cache_get(key) if use_cache else None
    if cached and datetime.now(UTC) - parse_iso(cached["fetched_at"]) < CACHE_FRESH:
        return CrustResult(endpoint, json.loads(cached["response_json"]), sha256_hex(cached["response_json"]),
                           cached["fetched_at"], True, 0.0)
    try:
        raw, credits = await _live(method, endpoint, body)
        data = json.loads(raw)  # malformed JSON raises here
    except (CrustdataError, httpx.HTTPError, json.JSONDecodeError) as e:
        stale = _cache_get(key)
        if stale and not (isinstance(e, CrustdataError) and e.status == 401):
            log.warning("crustdata %s failed (%s); serving cache from %s", endpoint, redact(e), stale["fetched_at"])
            return CrustResult(endpoint, json.loads(stale["response_json"]), sha256_hex(stale["response_json"]),
                               stale["fetched_at"], True, 0.0, served_stale=True)
        if isinstance(e, json.JSONDecodeError):
            raise CrustdataError(200, "Crustdata returned malformed JSON") from None
        if isinstance(e, httpx.TimeoutException):
            raise CrustdataError(None, "Crustdata timed out after 4 attempts") from None
        raise
    at = _cache_put(key, raw, credits)
    return CrustResult(endpoint, data, sha256_hex(raw), at, False, credits)


def parse_matches(data: Any) -> list[MatchEnvelope]:
    """Validate the identify/enrich envelope; nonsense raises CrustdataError (observation discarded)."""
    try:
        if not isinstance(data, list):
            raise ValueError("expected a top-level array")
        return [MatchEnvelope.model_validate(x) for x in data]
    except (ValidationError, ValueError) as e:
        raise CrustdataError(200, f"Crustdata response failed validation: {str(e)[:160]}") from None


async def credits() -> float | None:
    res = await call("/account/credits", None, method="GET", use_cache=False)
    d = res.data
    if isinstance(d, dict):
        for k in ("credits", "remaining_credits", "credits_remaining", "balance"):
            if k in d:
                return d[k]
    return d


async def identify(*, names: list[str] | None = None, domains: list[str] | None = None,
                   exact_match: bool | None = None) -> tuple[list[MatchEnvelope], CrustResult]:
    body: dict[str, Any] = {"names": names} if names else {"domains": domains}
    if exact_match is not None:
        body["exact_match"] = exact_match
    res = await call("/company/identify", body)
    return parse_matches(res.data), res


async def enrich(company_id: int, fields: list[str] | None = None) -> tuple[dict | None, float | None, CrustResult]:
    body = {"crustdata_company_ids": [company_id], "fields": fields or ENRICH_FIELDS}
    res = await call("/company/enrich", body)
    env = parse_matches(res.data)
    if not env or not env[0].matches:
        return None, None, res
    m = env[0].matches[0]
    return m.company_data, m.confidence_score, res


async def web_search(query: str, sources: list[str] | None = None) -> CrustResult:
    return await call("/web/search/live", {"query": query, "sources": sources or ["web"]})


def is_old(fetched_at: str, days: int) -> bool:
    return datetime.now(UTC) - parse_iso(fetched_at) > timedelta(days=days)
