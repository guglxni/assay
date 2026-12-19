import json

import httpx
import pytest
import respx
from tenacity import wait_none

from app import ledger, llmconfig, orchestrator, signing
from app.adapters import llm, sanctions
from app.config import settings
from app.main import _load_pipeline, create_submission

from . import fakes

VERSION = "20261219010101-demo"
CSV = """id,schema,name,aliases,dataset,birth_date
demo-co,Company,Acme Freights Private Limited,Acme Freight Pvt. Ltd.,demo_registry,
demo-person,Person,Zerava Flintwings,,demo_registry,
demo-sixth,Person,Velzor Sixthmoon,,demo_registry,
"""


@pytest.fixture
def cache_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "offline", False)
    cache = tmp_path / "sanctions"
    monkeypatch.setattr(settings, "sanctions_cache_dir", cache)
    return cache


@pytest.fixture
def cached_data(cache_dir):
    cache_dir.mkdir()
    (cache_dir / f"{VERSION}.csv").write_text(CSV, encoding="utf-8")


async def _issue(monkeypatch, name: str, decision_maker: str) -> dict:
    _load_pipeline()
    monkeypatch.setattr(llm, "_acompletion", fakes.fake_acompletion_factory())
    monkeypatch.setattr(llm, "_supports_schema", lambda model: True)
    enrich = fakes.enrich_response(headcount=120)
    company = enrich[0]["matches"][0]["company_data"]
    company["basic_info"]["name"] = name
    company["people"] = {"decision_makers": [{"basic_profile": {"name": n}} for n in (
        "", decision_maker, decision_maker.upper(), "Xarvix Onevale", "Xarvix Twovale", "Xarvix Threevale",
        "Xarvix Fourvale", "Velzor Sixthmoon",
    )]}
    fakes.mock_crustdata(respx, identify=fakes.identify_response(name=name), enrich=enrich)
    proposal = f"Proposer legal name: {name}\nWebsite: acmefreight.in\nTotal employees to be covered: 120\n"
    sid, _, _ = create_submission([("proposal.txt", proposal.encode())])
    llmconfig.bind(sid, llmconfig.from_headers({"x-assay-llm-model": "openai/gpt-4o-mini",
                                               "x-assay-llm-key": "test-only"}))
    await orchestrator.run_submission(sid)
    rows = ledger.step_rows(ledger.db(), sid)
    assert all(row["status"] == "done" for row in rows.values()), [dict(row) for row in rows.values()]
    assert respx.calls.call_count == 3  # two Identify lookups and the original Verify enrichment
    record = ledger.db().execute("SELECT * FROM records WHERE submission_id=?", (sid,)).fetchone()
    assert signing.verify_record(record["record_json"], record["signature_b64"])["valid"]
    return json.loads(record["record_json"])["decision"]


@respx.mock
async def test_company_and_decision_maker_hits_refer_in_signed_record(cached_data, monkeypatch):
    decision = await _issue(monkeypatch, "Acme Freight Pvt. Ltd.", "Zerava Flintwing")
    assert decision["outcome"] == "refer"
    rules = {rule["rule_id"]: rule for rule in decision["rules_fired"]}
    referral = rules["R-SANC-01"]
    assert referral["text"] == "Possible sanctions list match; a person must review"
    company, person = referral["evidence"]
    assert company == {"query": "Acme Freight Pvt. Ltd.", "matched_name": "Acme Freight Pvt. Ltd.",
                       "entity_id": "demo-co", "dataset": "demo_registry", "score": 100,
                       "url": "https://www.opensanctions.org/entities/demo-co/"}
    assert person["query"] == "Zerava Flintwing" and 92 <= person["score"] < 100
    assert person["entity_id"] == "demo-person"
    assert f"OpenSanctions sanctions, {VERSION}" in rules["N-SANC-01"]["detail"]


@respx.mock
async def test_near_misses_do_not_refer_and_release_is_recorded(cached_data, monkeypatch):
    decision = await _issue(monkeypatch, "Acme Flight Ltd", "Zerava Footpath")
    assert decision["outcome"] == "quote"
    rules = {rule["rule_id"]: rule for rule in decision["rules_fired"]}
    assert "R-SANC-01" not in rules
    note = rules["N-SANC-01"]["detail"]
    assert f"Screened against: OpenSanctions sanctions, {VERSION}" in note
    assert "CC BY-NC 4.0 (non-commercial use only)" in note


def test_offline_returns_empty_with_note_even_with_a_cached_match(cached_data, monkeypatch):
    monkeypatch.setattr(settings, "offline", True)
    result = sanctions.screen(["Acme Freight Ltd"], "company")
    assert result == []
    assert "ASSAY_OFFLINE=1" in result.note
    assert result.version is None


@respx.mock
def test_downloads_versioned_csv_then_reuses_cache(cache_dir):
    release_url = f"https://data.opensanctions.org/artifacts/sanctions/{VERSION}/targets.simple.csv"
    latest = respx.get(sanctions.DATA_URL).respond(302, headers={"Location": release_url})
    release = respx.get(release_url).respond(200, text=CSV)

    result = sanctions.screen(["Acme Freight"], "company")
    assert result.version == VERSION and result[0]["entity_id"] == "demo-co"
    assert sanctions.screen(["Zerava Flintwings"], "person")[0]["entity_id"] == "demo-person"
    assert sanctions.screen(["Zerava Flintwings"], "company") == []
    assert latest.call_count == release.call_count == 1
    assert "authorization" not in release.calls.last.request.headers
    assert "birth_date" not in (cache_dir / f"{VERSION}.csv").read_text(encoding="utf-8")


@respx.mock
def test_download_timeout_returns_visible_reason(cache_dir, monkeypatch):
    monkeypatch.setattr(sanctions._download.retry, "wait", wait_none())
    download = respx.get(sanctions.DATA_URL).mock(side_effect=httpx.ReadTimeout("timeout"))
    result = sanctions.screen(["Acme Freight"], "company")
    assert result == []
    assert "download timed out" in result.note
    assert download.call_count == 3
    assert not cache_dir.exists()
