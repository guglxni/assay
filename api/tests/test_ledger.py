import sqlite3

import pytest

from app import faults, ledger, orchestrator
from app.main import create_submission, idempotency_key

calls: list[str] = []


@pytest.fixture
def dummy_pipeline(monkeypatch):
    calls.clear()
    reg = {}
    for name in ledger.STEPS:
        async def fn(ctx, _n=name):
            calls.append(_n)
            ctx.write(lambda c, _n=_n: c.execute("UPDATE submissions SET applicant_name=? WHERE id=?",
                                                 (f"after-{_n}", ctx.submission_id)))
            return {"summary": f"{_n} ok"}
        reg[name] = fn
    monkeypatch.setattr(orchestrator, "REGISTRY", reg)


def test_idempotency_key_ignores_line_endings_and_order():
    a = idempotency_key([("a.txt", b"hello\r\nworld "), ("b.csv", b"x,y")])
    b = idempotency_key([("b.csv", b"x,y\n"), ("a.txt", b"hello\nworld")])
    assert a == b


def test_same_files_return_same_submission():
    s1, k1, e1 = create_submission([("a.txt", b"120 employees")])
    s2, k2, e2 = create_submission([("a.txt", b"120 employees")])
    assert (s1, k1) == (s2, k2) and not e1 and e2


async def test_full_run_marks_all_done(dummy_pipeline):
    sid, _, _ = create_submission([("a.txt", b"x")])
    await orchestrator.run_submission(sid)
    rows = ledger.step_rows(ledger.db(), sid)
    assert all(r["status"] == "done" for r in rows.values())
    assert calls == ledger.STEPS


async def test_kill_mid_verify_then_resume_on_boot(dummy_pipeline, monkeypatch):
    sid, _, _ = create_submission([("a.txt", b"x")])
    monkeypatch.setenv("ASSAY_FAULTS", "crash_in_verify")
    with pytest.raises(faults.SimulatedCrash):
        await orchestrator.run_submission(sid)
    conn = ledger.db()
    rows = ledger.step_rows(conn, sid)
    assert rows["resolve"]["status"] == "done" and rows["verify"]["status"] == "running"
    assert sid in ledger.unfinished_submissions(conn)
    # "restart": fault cleared, boot scan resumes from verify
    monkeypatch.delenv("ASSAY_FAULTS")
    calls.clear()
    for s in ledger.unfinished_submissions(conn):
        await orchestrator.run_submission(s)
    assert calls == ["verify", "compare", "price", "decide", "issue"]
    assert ledger.step_rows(conn, sid)["verify"]["attempt"] == 2


async def test_error_step_waits_for_explicit_resume(monkeypatch):
    state = {"fail": True}

    async def flaky(ctx):
        if state["fail"]:
            raise orchestrator.StepFailed("Crustdata returned 402: credits exhausted")
        return {}

    monkeypatch.setattr(orchestrator, "REGISTRY", {"intake": flaky})
    sid, _, _ = create_submission([("a.txt", b"y")])
    await orchestrator.run_submission(sid)
    conn = ledger.db()
    assert ledger.step_rows(conn, sid)["intake"]["error"] == "Crustdata returned 402: credits exhausted"
    assert sid not in ledger.unfinished_submissions(conn)
    state["fail"] = False
    orchestrator.reset_errors(conn, sid)
    await orchestrator.run_submission(sid)
    assert ledger.step_rows(conn, sid)["intake"]["status"] == "done"


def test_unique_keys_block_second_quote_record_payment():
    sid, _, _ = create_submission([("a.txt", b"z")])
    conn = ledger.db()
    conn.execute("INSERT INTO quotes(submission_id, quote_id, outcome, worksheet_json) VALUES (?,?,?,?)",
                 (sid, "q1", "quote", "{}"))
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO quotes(submission_id, quote_id, outcome, worksheet_json) VALUES (?,?,?,?)",
                     (sid, "q2", "quote", "{}"))
    conn.execute("INSERT INTO records VALUES (?,?,?,?,?,?)", ("r1", sid, "{}", "h", "s", "t"))
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO records VALUES (?,?,?,?,?,?)", ("r2", sid, "{}", "h", "s", "t"))
    conn.execute("INSERT INTO payments VALUES (?,?,?,?,?)", (sid, "i1", "intent", None, None))
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO payments VALUES (?,?,?,?,?)", (sid, "i2", "intent", None, None))


async def test_hash_chain_detects_tampering(dummy_pipeline):
    sid, _, _ = create_submission([("a.txt", b"chain")])
    await orchestrator.run_submission(sid)
    conn = ledger.db()
    entries = ledger.chain(conn, sid)
    assert len(entries) == 8  # received + 7 steps
    assert ledger.verify_chain(entries, sid)["valid"]
    conn.execute("UPDATE ledger_entries SET payload_json='{\"summary\":\"forged\"}' WHERE seq=?",
                 (entries[3]["seq"],))
    result = ledger.verify_chain(ledger.chain(conn, sid), sid)
    assert not result["valid"] and result["broken_at_seq"] == entries[3]["seq"]
