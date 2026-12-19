import json
from types import SimpleNamespace

import httpx
import pytest

from app import agent_tools, faults, ledger, llmconfig, orchestrator
from app.adapters import llm
from app.chaos import FAKE_KEY, fixture_transport, sandbox
from app.chaos_fixtures import COMPANY_ID, enrich_response, pune_files
from app.config import settings
from app.main import _load_pipeline, app
from app.pipeline import agent, fallback
from app.util import now_iso, parse_iso

TRACE_KEYS = {"step", "tool", "args", "summary", "credits", "url", "ok", "error", "at"}


@pytest.fixture(autouse=True)
def wire_pipeline():
    _load_pipeline()


def _fact(view: dict, field: str, claim: str | None = None) -> dict:
    return next(f for f in view["facts"] if f["field"] == field and (claim is None or f["claimed_value"] == claim))


def _response(tool: str, arguments: str):
    return llm.litellm.ModelResponse(choices=[{
        "message": {"role": "assistant", "tool_calls": [
            {"id": "call_fixture", "type": "function", "function": {"name": tool, "arguments": arguments}},
        ]},
    }])


async def test_shared_enrichment_budget_and_api_trace(monkeypatch):
    monkeypatch.setattr(settings, "agent_max_steps", 2)
    with sandbox(agentic=True) as sb:
        sid = await sb.submit_and_run(pune_files())
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            response = await client.get(f"/api/submissions/{sid}")
        assert response.is_success
        view = response.json()
        assert sb.transport.calls.count("/company/enrich") == 1
        assert all(step["status"] == "done" for step in view["steps"])
        trace = _fact(view, "headcount")["trace"]
        assert len(trace) == 1 and trace[0]["tool"] == "crustdata_enrich"
        assert _fact(view, "headcount")["trace_stop"] == "settled"
        office = _fact(view, "office", "Nagpur")
        assert office["state"] == "unverifiable"
        assert office["trace_stop"] == "max_steps"
        assert [step["step"] for step in office["trace"]] == [1, 2]
        assert [step["tool"] for step in office["trace"]] == ["crustdata_enrich", "crustdata_web_search"]
        for step in office["trace"]:
            assert step.keys() == TRACE_KEYS and isinstance(step["args"], dict) and isinstance(step["ok"], bool)
            assert parse_iso(step["at"]).tzinfo is not None
        assert not ledger.db().execute("SELECT 1 FROM agent_claim_runs WHERE pending_json IS NOT NULL").fetchone()
        assert (await sb.submit_and_run(pune_files())) == sid
        assert sb.view(sid)["artifacts"]["quote_id"] == view["artifacts"]["quote_id"]


async def test_pasted_company_submission_with_byok_headers(monkeypatch):
    pending = []
    monkeypatch.setattr(orchestrator.worker, "enqueue", pending.append)
    headers = {"X-Assay-LLM-Model": "openai/gpt-4o-mini", "X-Assay-LLM-Key": FAKE_KEY}
    text = "Quote for Acme Freight Pvt Ltd (acmefreight.in). They have 120 employees. Rs 3 lakh sum insured."
    with sandbox(agentic=True):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post("/api/submissions", data={"text": text}, headers=headers)
            assert response.status_code == 202
            sid = response.json()["submission_id"]
            assert pending == [sid]
            await orchestrator.run_submission(sid)
            view = (await client.get(f"/api/submissions/{sid}")).json()
            duplicate = await client.post("/api/submissions", data={"text": text}, headers=headers)
            assert duplicate.status_code == 200 and duplicate.json()["submission_id"] == sid
        assert view["artifacts"]["quote_id"]
        headcount = _fact(view, "headcount")
        assert (headcount["state"], headcount["source"], headcount["trace_stop"]) == ("verified", "crustdata", "settled")
        assert parse_iso(headcount["fetched_at"]).tzinfo is not None
        assert pending == [sid]


@pytest.mark.parametrize("failure", ["invalid_args", "provider"])
async def test_bad_model_output_never_dispatches_or_persists_key(failure, caplog):
    with sandbox(agentic=True) as sb:
        original = llm.acompletion_override.get()

        async def complete(**kwargs):
            if "tools" not in kwargs:
                return await original(**kwargs)
            assert kwargs["api_key"] == FAKE_KEY
            if failure == "provider":
                raise RuntimeError(f"Provider error with {FAKE_KEY}")
            return _response("crustdata_web_search", json.dumps({"focus": FAKE_KEY}))

        token = llm.acompletion_override.set(complete)
        try:
            sid = await sb.submit_and_run(pune_files())
        finally:
            llm.acompletion_override.reset(token)
        office = _fact(sb.view(sid), "office", "Nagpur")
        assert office["trace_stop"] == "error"
        assert not office["trace"][-1]["ok"]
        assert office["trace"][-1]["args"] == {}
        assert "/web/search/live" not in sb.transport.calls
        assert FAKE_KEY not in "\n".join(ledger.db().iterdump())
        assert FAKE_KEY not in caplog.text


@pytest.mark.parametrize("after_commit", [True, False])
async def test_resumes_mid_claim_without_repeating_paid_tool(after_commit, monkeypatch):
    with sandbox(agentic=True) as sb:
        original_record = agent._record
        original_execute = agent_tools.execute

        def record(run, name, *args, **kwargs):
            original_record(run, name, *args, **kwargs)
            if name == "crustdata_web_search":
                raise faults.SimulatedCrash("killed after result commit")

        async def execute(ctx, subject, name, args):
            result = await original_execute(ctx, subject, name, args)
            if name == "crustdata_web_search":
                raise faults.SimulatedCrash("killed after request, before result commit")
            return result

        with monkeypatch.context() as patch:
            if after_commit:
                patch.setattr(agent, "_record", record)
            else:
                patch.setattr(agent_tools, "execute", execute)
            sid = await sb.submit_and_run(pune_files())
        conn = ledger.db()
        assert ledger.step_rows(conn, sid)["verify"]["status"] == "running"
        assert sb.transport.calls.count("/web/search/live") == 1
        assert (conn.execute("SELECT COUNT(*) FROM agent_claim_runs WHERE pending_json IS NOT NULL").fetchone()[0]
                == (0 if after_commit else 1))

        ledger.reset_connection()
        llmconfig.bind(sid, llmconfig.from_headers({
            "x-assay-llm-model": "openai/gpt-4o-mini", "x-assay-llm-key": FAKE_KEY,
        }))
        await orchestrator.run_submission(sid)
        view = sb.view(sid)
        assert all(step["status"] == "done" for step in view["steps"])
        assert sb.transport.calls.count("/web/search/live") == sb.transport.calls.count("/company/enrich") == 1
        office = _fact(view, "office", "Nagpur")
        assert len(office["trace"]) == 2
        assert office["trace"][1]["ok"] is after_commit
        assert office["trace_stop"] == ("no_tools" if after_commit else "error")
        assert view["artifacts"]["quote_id"]


async def test_job_search_uses_structured_evidence_and_existing_math():
    enrich = enrich_response()
    company = enrich[0]["matches"][0]["company_data"]
    company.pop("headcount")
    base_transport = fixture_transport(enrich=enrich)

    def transport(endpoint, body):
        if endpoint != "/job/search":
            return base_transport(endpoint, body)
        assert body["filters"]["value"] == COMPANY_ID and body["limit"] == 1
        return 200, json.dumps({"job_listings": [{
            "company": {"basic_info": {"crustdata_company_id": COMPANY_ID}, "headcount": {"total": 142}},
            "metadata": {"date_updated": now_iso()}, "location": {"city": "Nagpur"},
        }]}), httpx.Headers({"x-credits-used": "0.03"})

    with sandbox(transport, agentic=True) as sb:
        original = llm.acompletion_override.get()

        async def complete(**kwargs):
            if "tools" in kwargs and json.loads(kwargs["messages"][-1]["content"])["field"] == "headcount":
                return _response("crustdata_job_search", "{}")
            return await original(**kwargs)

        token = llm.acompletion_override.set(complete)
        try:
            sid = await sb.submit_and_run(pune_files())
        finally:
            llm.acompletion_override.reset(token)
        view = sb.view(sid)
        headcount = _fact(view, "headcount")
        assert (headcount["state"], headcount["observed"], headcount["endpoint"]) == ("verified", "142", "/job/search")
        assert headcount["field_path"] == "job_listings.company.headcount.total"
        assert headcount["trace_stop"] == "settled"
        assert headcount["trace"][1]["credits"] == 0.03
        assert _fact(view, "office", "Nagpur")["state"] == "unverifiable"


async def test_web_judgment_provider_failure_keeps_reported_search_credits(monkeypatch):
    base_transport = fixture_transport()

    def transport(endpoint, body):
        if endpoint != "/web/search/live":
            return base_transport(endpoint, body)
        return 200, json.dumps({"success": True, "results": [{
            "url": "https://example.com/news", "snippet": "Acme Freight opened a Nagpur office.",
        }]}), httpx.Headers({"x-credits-used": "1"})

    original_complete = llm.complete_json

    async def complete(**kwargs):
        if kwargs["purpose"] == "safe_judge":
            raise llm.LLMError(f"Provider refused {FAKE_KEY}")
        return await original_complete(**kwargs)

    monkeypatch.setattr(llm, "complete_json", complete)
    with sandbox(transport, agentic=True) as sb:
        sid = await sb.submit_and_run(pune_files())
        office = _fact(sb.view(sid), "office", "Nagpur")
        assert office["state"] == "unverifiable" and office["trace_stop"] == "error"
        step = office["trace"][-1]
        assert step["tool"] == "crustdata_web_search" and not step["ok"]
        assert step["credits"] == 1.0 and "judgment model" in step["error"]
        assert FAKE_KEY not in "\n".join(ledger.db().iterdump())


@pytest.mark.parametrize("offline, supported", [(True, True), (False, False)])
async def test_offline_and_unsupported_model_use_fixed_lookup(monkeypatch, offline, supported):
    monkeypatch.setattr(settings, "offline", offline)
    monkeypatch.setattr(llm.litellm, "supports_function_calling", lambda **kwargs: supported)
    with sandbox() as sb:
        token = fallback.enabled.set(True)
        # Keep the fallback chain on its fixed path without making public web calls.
        async def no_evidence(*args):
            return []

        monkeypatch.setattr(fallback, "observe", no_evidence)
        try:
            sid = await sb.submit_and_run(pune_files())
        finally:
            fallback.enabled.reset(token)
        headcount = _fact(sb.view(sid), "headcount")
        assert headcount["state"] == "verified"
        assert headcount["trace"] == [] and headcount["trace_stop"] == "no_tools"


@pytest.mark.parametrize("quote, value", [("Acme Freight employs 120 workers.", "900"), ("Acme Freight employs 900.", "900")])
async def test_safe_judgment_needs_a_quote_and_value_present_in_the_source(monkeypatch, quote, value):
    async def judge(**kwargs):
        return fallback.Judgment(verdict="refutes", quote=quote, value=value), None

    monkeypatch.setattr(llm, "complete_json", judge)
    subject = agent_tools.Subject("headcount", "120", [], "Acme Freight", "acmefreight.in", 1)
    output = await agent_tools._web_observation(
        SimpleNamespace(submission_id="test"), subject, "Acme Freight employs 120 workers.", "https://acmefreight.in/about",
        "company_site", "/about", "snapshot", now_iso(), official=True,
    )
    assert output == []
