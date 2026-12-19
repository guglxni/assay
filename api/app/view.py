"""Read models for the API: the full ledger view of a submission."""

from __future__ import annotations

import json
import sqlite3

from . import ledger
from .pipeline.agent import trace_entry
from .pipeline.common import active_claims, facts_with_evidence, reviewed_intake
from .pipeline.verify import VERIFIABLE


def list_view(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        """SELECT s.id AS submission_id, s.status, s.applicant_name, s.received_at, q.outcome, q.premium_inr,
                  q.quote_id FROM submissions s LEFT JOIN quotes q ON q.submission_id = s.id
                  AND q.superseded_by IS NULL
           ORDER BY s.received_at DESC LIMIT 200"""
    ).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["score"] = (ledger.step_output(conn, r["submission_id"], "compare") or {}).get("score")
        out.append(d)
    return out


def submission_view(conn: sqlite3.Connection, sid: str) -> dict | None:
    sub = conn.execute("SELECT * FROM submissions WHERE id=?", (sid,)).fetchone()
    if not sub:
        return None
    step_rows = ledger.step_rows(conn, sid)
    steps = [{k: step_rows[n][k] for k in ("name", "status", "attempt", "started_at", "finished_at", "error")}
             | {"summary": (json.loads(step_rows[n]["output_json"]) if step_rows[n]["output_json"] else {})
                .get("summary")} for n in ledger.STEPS if n in step_rows]
    res = conn.execute("SELECT * FROM resolutions WHERE submission_id=?", (sid,)).fetchone()
    company = None
    if res:
        crow = conn.execute("SELECT * FROM companies WHERE crustdata_company_id=?",
                            (res["crustdata_company_id"],)).fetchone() if res["crustdata_company_id"] else None
        company = {"crustdata_company_id": res["crustdata_company_id"],
                   "name": crow["name"] if crow else None, "primary_domain": crow["primary_domain"] if crow else None,
                   "resolution": {"method": res["method"], "confidence": res["confidence"],
                                  "merge_log": json.loads(res["merge_log_json"] or "[]")}}
    claims = [{"claim_id": r["id"], "field": r["field"], "claimed": r["claimed_value"], "material": r["material"],
               "provenance": json.loads(r["provenance_json"]), "contradicts_claim_id": r["contradicts_claim_id"]}
              for r in conn.execute("SELECT * FROM claims WHERE submission_id=? ORDER BY rowid", (sid,)).fetchall()]
    active_terms = {r["id"] for r in active_claims(conn, sid) if r["field"] in ("sum_insured", "start_date")}
    facts = facts_with_evidence(conn, sid)
    stops = {r["claim_id"]: r["stop"] for r in conn.execute(
        "SELECT claim_id, stop FROM agent_claim_runs WHERE submission_id=? AND revision=?",
        (sid, sub["revision"]),
    )}
    traces: dict[str, list[dict]] = {}
    for trace_row in conn.execute(
        "SELECT a.* FROM agent_steps a JOIN agent_claim_runs r USING(submission_id, claim_id) "
        "WHERE a.submission_id=? AND r.revision=? ORDER BY a.claim_id, a.step",
        (sid, sub["revision"]),
    ):
        traces.setdefault(trace_row["claim_id"], []).append(trace_entry(trace_row))
    for f in facts:
        f["trace"] = traces.get(f["claim_id"], [])
        f["trace_stop"] = stops.get(f["claim_id"], "no_tools") if f["field"] in VERIFIABLE else None
        f["observations"] = [dict(o) for o in conn.execute(
            "SELECT id, source, endpoint, field_path, value, fetched_at, weight, confidence, snapshot_hash, "
            "support_quote, url FROM observations WHERE claim_id=? AND source!='watcher_test' ORDER BY confidence DESC",
            (f["claim_id"],)).fetchall()]
    q = conn.execute("SELECT * FROM quotes WHERE submission_id=? AND superseded_by IS NULL", (sid,)).fetchone()
    rec = conn.execute("SELECT id FROM records WHERE submission_id=? AND revision=?",
                       (sid, q["revision"])).fetchone() if q else None
    intake = reviewed_intake(conn, sid, ledger.step_output(conn, sid, "intake"))
    decide = ledger.step_output(conn, sid, "decide")
    price = ledger.step_output(conn, sid, "price")
    issue = ledger.step_output(conn, sid, "issue")
    credits = conn.execute("SELECT COALESCE(SUM(credits),0) AS c FROM credit_log").fetchone()["c"]
    return {
        "submission_id": sid, "status": sub["status"], "received_at": sub["received_at"], "revision": sub["revision"],
        "applicant_name": sub["applicant_name"], "files": json.loads(sub["raw_files_json"]), "steps": steps,
        "company": company, "claims": claims, "facts": facts,
        "answers": [c for c in claims if c["provenance"].get("source") == "broker_answer"],
        "watch_events": [json.loads(r["payload_json"]) for r in conn.execute(
            "SELECT payload_json FROM watch_events WHERE submission_id=? ORDER BY rowid", (sid,))],
        "terms": [c for c in claims if c["claim_id"] in active_terms],
        "contradictions": intake.get("contradictions", []), "missing": intake.get("missing", []),
        "security_notes": intake.get("security_notes", []), "census": intake.get("census"),
        "score": (ledger.step_output(conn, sid, "compare") or {}).get("score"),
        "worksheet": price.get("worksheet"), "sum_insured": price.get("sum_insured"),
        "decision": {"outcome": decide.get("outcome"), "rules_fired": decide.get("rules_fired", []),
                     "question": decide.get("question"), "reasons": []} if decide else None,
        "artifacts": {"quote_id": q["quote_id"] if q else None, "quote_letter_md": q["letter_md"] if q else None,
                      "revision": q["revision"] if q else None,
                      "broker_email_draft": q["broker_email_md"] if q else None,
                      "record_id": rec["id"] if rec else None, "writer": issue.get("writer")},
        "llm_calls": [dict(r) for r in conn.execute(
            "SELECT purpose, provider, model, prompt_version, mode, ok, error, at FROM llm_calls "
            "WHERE submission_id=? ORDER BY id", (sid,)).fetchall()],
        "credits_used_total": credits,
    }
