import asyncio
import json
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
import pytest
import respx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from app import ledger, llmconfig, orchestrator
from app.adapters import llm
from app.main import app

from . import fakes

MODEL = "openai/gpt-4o-mini"
KEY = "mcp-user-key-fixture"
URL = "http://localhost:8000/mcp"


@asynccontextmanager
async def connected() -> AsyncIterator[tuple[ClientSession, httpx.AsyncClient]]:
    headers = {"X-Assay-LLM-Model": MODEL, "X-Assay-LLM-Key": KEY}
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), headers=headers) as http,
        streamable_http_client(URL, http_client=http) as (read, write, _),
        ClientSession(read, write) as session,
    ):
        await session.initialize()
        yield session, http


@pytest.fixture
def llm_calls(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    calls: list[str] = []
    complete = fakes.fake_acompletion_factory()

    async def acompletion(**kwargs):
        assert kwargs["api_key"] == KEY
        calls.append(kwargs["model"])
        response = await complete(**kwargs)
        if kwargs["response_format"]["json_schema"]["name"] == "ClaimList":
            message = response.choices[0].message
            data = json.loads(message.content)
            doc = kwargs["messages"][-1]["content"]
            labels = {"Proposer company name": "trading_name", "Office count": "office_count", "Office city": "office"}
            for label, field in labels.items():
                for match in re.finditer(rf"^{label}: (.+)$", doc, re.MULTILINE):
                    data["claims"].append({"field": field, "claimed_value": match[1], "quote": match[0]})
            message.content = json.dumps(data)
        return response

    monkeypatch.setattr(llm, "_acompletion", acompletion)
    monkeypatch.setattr(llm, "_supports_schema", lambda _: True)
    return calls


@pytest.fixture(autouse=True)
def fresh_worker(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(orchestrator, "worker", orchestrator.Worker())


async def test_mcp_tools_share_the_rest_ledger(llm_calls):
    args = {"company_name": "Acme Freight", "domain": "acmefreight.in", "headcount": 120,
            "offices": ["Pune", "Mumbai"], "industry": "logistics"}
    with respx.mock as router:
        fakes.mock_crustdata(router)
        async with connected() as (session, http):
            tools = {tool.name: tool for tool in (await session.list_tools()).tools}
            assert set(tools) == {"verify_company_claims", "get_quote", "audit_export"}
            assert set(tools["verify_company_claims"].inputSchema["properties"]) == set(args)
            assert tools["verify_company_claims"].inputSchema["required"] == ["company_name"]

            first, repeat = await asyncio.gather(
                session.call_tool("verify_company_claims", args),
                session.call_tool("verify_company_claims", dict(reversed(list(args.items())))),
            )
            assert not first.isError and not repeat.isError, (first.content, repeat.content)
            result = first.structuredContent
            assert result == repeat.structuredContent
            assert result["status"] == "quoted"
            sid = result["submission_id"]
            facts = {(fact["field"], fact["claimed_value"]): fact for fact in result["facts"]}
            assert ("trading_name", "Acme Freight") in facts
            assert ("office", "Pune") in facts and ("office", "Mumbai") in facts
            headcount = facts["headcount", "120"]
            assert headcount["state"] == "verified" and headcount["observed"] == "142"
            assert headcount["source"] == "crustdata" and headcount["fetched_at"]
            assert headcount["observations"][0]["field_path"] == "headcount.total"

            quote = (await session.call_tool("get_quote", {"submission_id": sid})).structuredContent
            rest = (await http.get(f"http://localhost:8000/api/submissions/{sid}")).json()
            assert quote["decision"] == rest["decision"]["outcome"] == "quote"
            assert quote["quote_id"] == rest["artifacts"]["quote_id"]
            assert quote["premium_inr_illustrative"] == rest["worksheet"]["premium_inr"] > 0
            rest_repeat = await http.post("http://localhost:8000/api/submissions", data={"text": (
                "Proposer company name: Acme Freight\nWebsite: acmefreight.in\n"
                "Total employees to be covered: 120\nIndustry: logistics\nOffice city: Pune\nOffice city: Mumbai"
            )})
            assert rest_repeat.status_code == 200 and rest_repeat.json()["submission_id"] == sid

            audit = (await session.call_tool("audit_export", {"submission_id": sid})).structuredContent
            rest_audit = (await http.get(f"http://localhost:8000/audit/{sid}/export")).json()
            assert audit == rest_audit
            assert audit["signature_verify"]["valid"] and audit["chain_verify"]["valid"]
        assert len(router.calls) == 3  # Identify by domain and name, then Enrich once.

    assert llm_calls and set(llm_calls) == {MODEL}
    conn = ledger.db()
    for table in ("submissions", "quotes", "records"):
        assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 1
    assert llmconfig.resolve(sid) is None
    assert KEY not in "\n".join(conn.iterdump())


async def test_mcp_key_failure_is_visible_and_redacted(monkeypatch, caplog):
    monkeypatch.setenv("ASSAY_FAULTS", "llm_bad_key")
    async with connected() as (session, _):
        failed = await session.call_tool("verify_company_claims", {"company_name": "Acme Freight"})
        assert not failed.isError
        result = failed.structuredContent
        assert result["status"] == "failed" and result["facts"] == []
        assert "LLM key rejected" in result["errors"][0]["error"]
        quote = (await session.call_tool("get_quote", {"submission_id": result["submission_id"]})).structuredContent
        assert quote["quote_id"] is None and quote["premium_inr_illustrative"] is None
        missing = await session.call_tool("audit_export", {"submission_id": "sub_missing"})
        assert missing.isError and "No such submission" in missing.content[0].text

    assert KEY not in failed.model_dump_json()
    assert KEY not in caplog.text
    assert KEY not in "\n".join(ledger.db().iterdump())


async def test_mcp_source_failure_returns_unverifiable_facts(llm_calls):
    with respx.mock as router:
        router.post("https://api.crustdata.com/company/identify").respond(402)
        async with connected() as (session, _):
            call = await session.call_tool("verify_company_claims", {"company_name": "Acme Freight", "offices": 3})
        assert len(router.calls) == 1

    assert not call.isError, call.content
    result = call.structuredContent
    assert result["status"] == "declined"
    assert {fact["field"] for fact in result["facts"]} == {"trading_name"}
    assert ("office_count", "3") in {(claim["field"], claim["claimed"]) for claim in result["claims"]}
    assert all(fact["state"] == "unverifiable" and not fact["observations"] for fact in result["facts"])
    assert "credits exhausted (402)" in result["errors"][0]["error"]
