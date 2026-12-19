import asyncio
import json
import sqlite3

import httpx
import pytest
import respx

from app import ledger, orchestrator, signing
from app.main import app

from . import fakes
from .test_pipeline import KEY, run, wired  # noqa: F401

HEADERS = {"X-Assay-LLM-Model": "openai/gpt-4o-mini", "X-Assay-LLM-Key": KEY}
OFFICES = ("Pune, Maharashtra", "Mumbai, Maharashtra", "Nagpur, Maharashtra")


async def completed_view(client: httpx.AsyncClient, url: str) -> dict:
    async with asyncio.timeout(5):
        while True:
            view = (await client.get(url)).json()
            if view["steps"][-1]["status"] == "done" or view["status"] == "failed":
                return view
            await asyncio.sleep(0.01)


@pytest.mark.parametrize("extra_office", [False, True])
@respx.mock
async def test_broker_answer_reprices_and_keeps_old_record(monkeypatch, extra_office):
    fakes.mock_crustdata(respx, enrich=fakes.enrich_response(offices=OFFICES))
    sid, before = await run(fakes.pune_files(headcount_pdf=140, extra_office=extra_office))
    assert before["decision"]["outcome"] == "refer"
    question = before["decision"]["question"]
    assert question["field"] == "headcount"
    assert before["worksheet"]["lives"] == 140
    path = f"/api/submissions/{sid}"
    old_quote_id, old_record_id = (before["artifacts"][key] for key in ("quote_id", "record_id"))
    worker = orchestrator.Worker()
    monkeypatch.setattr(orchestrator, "worker", worker)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        record_path = f"/api/records/{old_record_id}"
        old_record = (await client.get(record_path)).json()
        response = await client.post(f"{path}/answer", headers=HEADERS, json={
            "field": "headcount", "value": "120", "fact_id": question["fact_id"], "note": "Confirmed cover count",
        })
        assert response.status_code == 202, response.text
        assert response.json()["revision"] == 1
        assert worker.queue.get_nowait() == sid
        pending = (await client.get(path)).json()
        assert [s["status"] for s in pending["steps"]] == ["done", "done"] + ["pending"] * 5
        assert (await client.post(f"{path}/answer", json={"field": "headcount", "value": "120"})).status_code == 409
        # Recover the pending work from SQLite as a worker would after restart.
        async with app.router.lifespan_context(app):
            after = await completed_view(client, path)
        assert after["revision"] == after["artifacts"]["revision"] == 1
        assert after["worksheet"]["lives"] == 120
        assert after["artifacts"]["quote_id"] != old_quote_id
        assert after["decision"]["outcome"] == ("refer" if extra_office else "quote")
        assert [c["field"] for c in after["contradictions"]] == (["office_count"] if extra_office else [])
        assert [s["attempt"] for s in after["steps"]] == [1, 1, 2, 2, 2, 2, 2]
        answer, = after["answers"]
        assert answer["provenance"]["source"] == "broker_answer"
        assert answer["provenance"]["quote"] == "120" and answer["provenance"]["answered_at"]
        headcount, = [f for f in after["facts"] if f["field"] == "headcount"]
        assert (headcount["claim_id"], headcount["state"], headcount["source"]) == (
            answer["claim_id"], "verified", "crustdata",
        )
        assert (await client.get(record_path)).json() == old_record
        assert (await client.post("/api/records/verify", json=old_record)).json()["valid"]
        audit = (await client.get(f"/api/audit/{sid}/export")).json()
        assert audit["verified"] and audit["record"]["record_id"] == after["artifacts"]["record_id"]

    conn = ledger.db()
    assert conn.execute("SELECT superseded_by FROM quotes WHERE quote_id=?", (old_quote_id,)).fetchone()[0] == (
        after["artifacts"]["quote_id"]
    )
    assert conn.execute("SELECT COUNT(*) FROM records WHERE submission_id=?", (sid,)).fetchone()[0] == 2
    assert "broker_answer" in {entry["kind"] for entry in audit["chain"]}
    assert "broker_answer" in {event["type"] for event in ledger.events_after(conn, sid, 0)}


@respx.mock
async def test_broker_answer_without_independent_evidence_is_unverifiable(monkeypatch):
    fakes.mock_crustdata(respx, enrich=[])
    sid, _ = await run(fakes.pune_files(headcount_pdf=140))
    monkeypatch.setattr(orchestrator, "worker", orchestrator.Worker())
    path = f"/api/submissions/{sid}"
    async with (app.router.lifespan_context(app),
                httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client):
        response = await client.post(f"{path}/answer", headers=HEADERS, json={"field": "headcount", "value": "120"})
        assert response.status_code == 202
        after = await completed_view(client, path)
    headcount, = [f for f in after["facts"] if f["field"] == "headcount"]
    assert headcount["state"] == "unverifiable"
    assert headcount["observations"] == []


@respx.mock
async def test_watch_delivery_suggests_premium_change_without_reissuing():
    fakes.mock_crustdata(respx, enrich=fakes.enrich_response(headcount=141, offices=OFFICES))
    files = [(name, data.replace(b"120", b"141")) for name, data in fakes.pune_files()]
    sid, before = await run(files)
    assert before["decision"]["outcome"] == "quote"
    assert before["worksheet"]["lives"] == 141
    path = f"/api/submissions/{sid}"
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post(f"{path}/watch/test", json={
            "field": "headcount", "new_value": 180, "source_note": "Test delivery from watcher",
        })
        assert response.status_code == 200, response.text
        result = response.json()
        suggestion = result["suggestion"]
        assert (suggestion["old_state"], suggestion["new_state"]) == ("verified", "differs")
        old_premium = before["worksheet"]["premium_inr"]
        new_premium = round(180 * 6000 * 1.15 * (1 + 0.1 * 2 / 3) * 1.15, -2)
        assert (suggestion["old_premium"], suggestion["new_premium"]) == (old_premium, new_premium)
        assert suggestion["delta_pct"] == round(100 * (new_premium - old_premium) / old_premium, 2)
        small = await client.post(f"{path}/watch/test", json={
            "field": "headcount", "new_value": 145, "source_note": "Small change",
        })
        assert small.status_code == 200 and small.json()["suggestion"] is None
        after = (await client.get(path)).json()

    delivery, small_delivery = after["watch_events"]
    assert delivery["watch_event_id"] == result["watch_event_id"] and delivery["suggestion"] == suggestion
    assert delivery["observation"]["source"] == "watcher_test" and delivery["observation"]["fetched_at"]
    assert small_delivery["suggestion"] is None
    assert after["artifacts"] == before["artifacts"] and after["worksheet"] == before["worksheet"]
    assert after["facts"] == before["facts"]
    assert after["revision"] == 0
    events = [json.loads(e["data_json"]) for e in ledger.events_after(ledger.db(), sid, 0) if e["type"] == "watch_event"]
    assert events == after["watch_events"]


def test_migrates_legacy_quote_and_signed_record(tmp_path):
    path = str(tmp_path / "legacy.db")
    conn = sqlite3.connect(path)
    conn.executescript("""
        CREATE TABLE submissions (id TEXT PRIMARY KEY);
        CREATE TABLE quotes (
            submission_id TEXT PRIMARY KEY REFERENCES submissions(id), quote_id TEXT UNIQUE NOT NULL,
            outcome TEXT NOT NULL, worksheet_json TEXT NOT NULL, premium_inr INTEGER, rates_version TEXT,
            guidelines_version TEXT, letter_md TEXT, broker_email_md TEXT, question_json TEXT
        );
        CREATE TABLE records (
            id TEXT PRIMARY KEY, submission_id TEXT UNIQUE NOT NULL REFERENCES submissions(id),
            record_json TEXT NOT NULL, sha256 TEXT NOT NULL, signature_b64 TEXT NOT NULL, issued_at TEXT NOT NULL
        );
        INSERT INTO submissions VALUES ('sub_old');
        INSERT INTO quotes (submission_id, quote_id, outcome, worksheet_json) VALUES ('sub_old', 'q_old', 'refer', '{}');
    """)
    record = {"record_id": "rec_old", "submission_id": "sub_old", "quote_id": "q_old"}
    canonical, digest, signature = signing.sign_record(record)
    conn.execute("INSERT INTO records VALUES (?,?,?,?,?,?)",
                 ("rec_old", "sub_old", canonical, digest, signature, "2026-12-19T00:00:00+00:00"))
    conn.commit()
    conn.close()

    for _ in range(2):
        conn = ledger.connect(path)
        assert conn.execute("SELECT revision FROM submissions").fetchone()[0] == 0
        assert tuple(conn.execute("SELECT quote_id, revision, superseded_by FROM quotes").fetchone()) == (
            "q_old", 0, None,
        )
        saved = conn.execute("SELECT * FROM records WHERE id='rec_old'").fetchone()
        assert saved["revision"] == 0 and saved["record_json"] == canonical and saved["signature_b64"] == signature
        assert signing.verify_record(saved["record_json"], saved["signature_b64"])["valid"]
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        conn.close()
