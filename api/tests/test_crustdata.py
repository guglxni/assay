import httpx
import pytest
import respx

from app import ledger
from app.adapters import crustdata

IDENT = [{"matched_on": "acme.in", "match_type": "domain", "matches": [
    {"confidence_score": 1.0, "company_data": {"crustdata_company_id": 42,
                                               "basic_info": {"name": "Acme", "primary_domain": "acme.in"}}}]}]


@pytest.fixture(autouse=True)
def online(monkeypatch):
    monkeypatch.setattr(crustdata, "_fault_429_served", set())
    monkeypatch.setattr(crustdata, "_wait", lambda rs: 0)


@respx.mock
async def test_identify_parses_and_logs_credits():
    respx.post("https://api.crustdata.com/company/identify").mock(
        return_value=httpx.Response(200, json=IDENT, headers={"x-credits-used": "0.2"}))
    env, res = await crustdata.identify(domains=["acme.in"])
    assert env[0].matches[0].company_data["crustdata_company_id"] == 42
    assert res.snapshot_hash and not res.from_cache
    row = ledger.db().execute("SELECT credits, status FROM credit_log").fetchone()
    assert (row["credits"], row["status"]) == (0.2, 200)


@respx.mock
async def test_second_call_hits_cache_without_spending():
    route = respx.post("https://api.crustdata.com/company/identify").mock(
        return_value=httpx.Response(200, json=IDENT))
    await crustdata.identify(domains=["acme.in"])
    _, res = await crustdata.identify(domains=["acme.in"])
    assert res.from_cache and route.call_count == 1


@respx.mock
async def test_402_is_not_retried():
    route = respx.post("https://api.crustdata.com/company/identify").mock(return_value=httpx.Response(402))
    with pytest.raises(crustdata.CrustdataError) as e:
        await crustdata.identify(domains=["acme.in"])
    assert e.value.status == 402 and route.call_count == 1


@respx.mock
async def test_429_retries_then_succeeds():
    route = respx.post("https://api.crustdata.com/company/identify").mock(side_effect=[
        httpx.Response(429, headers={"x-ratelimit-reset": "1"}), httpx.Response(200, json=IDENT)])
    env, _ = await crustdata.identify(domains=["acme.in"])
    assert route.call_count == 2 and env[0].matches


@respx.mock
async def test_timeout_serves_stale_cache(monkeypatch):
    respx.post("https://api.crustdata.com/company/identify").mock(return_value=httpx.Response(200, json=IDENT))
    await crustdata.identify(domains=["acme.in"])
    ledger.db().execute("UPDATE cache SET fetched_at='2026-01-01T00:00:00.000000Z'")
    monkeypatch.setenv("ASSAY_FAULTS", "crustdata_timeout")
    _, res = await crustdata.identify(domains=["acme.in"])
    assert res.served_stale and res.fetched_at.startswith("2026-01-01")


async def test_nonsense_fails_validation(monkeypatch):
    monkeypatch.setenv("ASSAY_FAULTS", "crustdata_nonsense")
    with pytest.raises(crustdata.CrustdataError, match="malformed|validation"):
        await crustdata.identify(domains=["nonsense.in"])
