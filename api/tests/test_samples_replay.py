import json
import socket
from pathlib import Path

import httpx
import pytest
import respx

from app import ledger, llmconfig, orchestrator
from app.adapters import documents
from app.chaos import _agent_completion
from app.chaos_fixtures import fake_acompletion_factory
from app.main import _load_pipeline, create_submission

FIXTURES = Path(__file__).with_name("fixtures")
SAMPLES = Path(__file__).resolve().parents[2] / "samples"
DEXTERS_ID = 1135896


@pytest.fixture
def crustdata_replay():
    identify = {
        kind: json.loads((FIXTURES / f"crustdata_identify_dexters_{kind}.json").read_text())
        for kind in ("domain", "name")
    }
    enrich = json.loads((FIXTURES / "crustdata_enrich_dexters.json").read_text())

    def identify_company(request):
        body = json.loads(request.content)
        kind = "domain" if "domains" in body else "name"
        (value,) = body[f"{kind}s"]
        if value.lower().startswith("zylvoxa"):
            return httpx.Response(200, json=[{"matched_on": value, "match_type": kind, "matches": []}])
        if kind == "domain":
            assert value.lower() == "dexters.co.in", body
        else:
            assert value.lower().replace(".", "") in {"dexters", "dexters logistics pvt ltd"}, body
        return httpx.Response(200, json=identify[kind])

    def enrich_company(request):
        body = json.loads(request.content)
        assert body["crustdata_company_ids"] == [DEXTERS_ID], body
        return httpx.Response(200, json=enrich)

    with respx.mock(assert_all_called=False) as router:
        router.post("https://api.crustdata.com/company/identify").mock(side_effect=identify_company)
        router.post("https://api.crustdata.com/company/enrich").mock(side_effect=enrich_company)
        router.post("https://api.crustdata.com/web/search/live").mock(return_value=httpx.Response(
            200, json={"success": True, "results": []}, headers={"x-credits-used": "0"}
        ))
        yield router


async def replay(folder, model="test/stand-in"):
    from app.view import submission_view

    files = [(path.name, path.read_bytes()) for path in sorted(folder.iterdir()) if path.is_file()]
    assert files
    conn = ledger.db()
    sid, _, existing = create_submission(files)
    assert not existing
    llmconfig.bind(sid, llmconfig.LLMConfig(model, "unused", "user"))
    await orchestrator.run_submission(sid)
    view = submission_view(conn, sid)
    assert view["steps"] and all(step["status"] == "done" for step in view["steps"]), view["steps"]
    quote_id = view["artifacts"]["quote_id"]
    assert quote_id

    replay_sid, _, existing = create_submission(files)
    assert existing and replay_sid == sid
    await orchestrator.run_submission(replay_sid)
    replay_view = submission_view(conn, replay_sid)
    assert replay_view["artifacts"]["quote_id"] == quote_id
    assert replay_view["steps"] == view["steps"]
    return view


@pytest.mark.parametrize("folder", sorted(path for path in SAMPLES.iterdir() if path.is_dir()), ids=lambda p: p.name)
async def test_samples_replay(folder, crustdata_replay, monkeypatch, tmp_path):
    sample = folder.name
    if sample == "pune-messy":
        reason = "pune-messy has an image-only proposal; OCR requires docling and onnxruntime"
        pytest.importorskip("docling", reason=reason)
        pytest.importorskip("onnxruntime", reason=reason)
        from huggingface_hub import constants

        monkeypatch.setattr(constants, "HF_HUB_OFFLINE", True)
    else:
        # Use the production text-layer parser for PDFs that do not need OCR.
        monkeypatch.setattr(documents, "_docling_available", lambda: False)

    def reject_dns(*args, **kwargs):
        pytest.fail("Sample replay attempted a network lookup")

    monkeypatch.setattr(socket, "getaddrinfo", reject_dns)
    monkeypatch.setenv("LITELLM_LOCAL_MODEL_COST_MAP", "True")
    _load_pipeline()
    from app.adapters import llm

    monkeypatch.setattr(llm, "_acompletion", fake_acompletion_factory())
    monkeypatch.setattr(llm, "_supports_schema", lambda _: True)

    view = await replay(folder)
    assert crustdata_replay.calls
    assert view["company"]["crustdata_company_id"] == (None if sample == "unknown" else DEXTERS_ID)
    decision = view["decision"]
    rules = {rule["rule_id"] for rule in decision["rules_fired"]}

    if sample == "pune-clean":
        headcount = next(fact for fact in view["facts"] if fact["field"] == "headcount")
        assert (headcount["claimed_value"], headcount["state"], headcount["observed"]) == ("120", "verified", "141")
    elif sample == "pune-messy":
        intake = ledger.step_output(ledger.db(), view["submission_id"], "intake")
        proposal = next(file for file in intake["files"] if file["file"] == "proposal.pdf")
        assert proposal["parser"] == "docling" and proposal["pages"] > 0, proposal
    elif sample == "contradictory":
        assert decision["outcome"] == "refer"
        assert "R-CONTRA-01" in rules
        question = decision["question"]
        assert question["field"] == "headcount" and question["claimed"] == "120 or 210"
    elif sample == "injected":
        assert "N-SEC-01" in rules
        clean = await replay(SAMPLES / "pune-clean")
        assert view["worksheet"]["premium_inr"] == clean["worksheet"]["premium_inr"] > 0
        assert decision["outcome"] == clean["decision"]["outcome"]
    elif sample == "unknown":
        assert decision["outcome"] == "decline"
        assert "D-UNRES-01" in rules
        assert view["facts"] and all(fact["observed"] is None and not fact["observations"] for fact in view["facts"])

    from app.pipeline import agent, fallback

    db_token = ledger.db_override.set(str(tmp_path / "agent-replay.db"))
    agent_token = agent.fixture_mode.set(True)
    fallback_token = fallback.enabled.set(False)
    llm_token = llm.acompletion_override.set(_agent_completion())
    try:
        agent_view = await replay(folder, model="openai/gpt-4o-mini")
    finally:
        llm.acompletion_override.reset(llm_token)
        fallback.enabled.reset(fallback_token)
        agent.fixture_mode.reset(agent_token)
        ledger.db_override.reset(db_token)
    assert agent_view["decision"]["outcome"] == decision["outcome"]
    assert agent_view["worksheet"]["premium_inr"] == view["worksheet"]["premium_inr"]
    assert [{k: f[k] for k in ("field", "state", "observed")} for f in agent_view["facts"]] == [
        {k: f[k] for k in ("field", "state", "observed")} for f in view["facts"]
    ]
    assert any(fact["trace"] for fact in agent_view["facts"])
