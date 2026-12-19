"""Read models for the API: the full ledger view of a submission."""

from __future__ import annotations

import json
import sqlite3

from . import ledger


def list_view(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        """SELECT s.id, s.status, s.applicant_name, s.received_at, q.outcome, q.premium_inr, q.quote_id
           FROM submissions s LEFT JOIN quotes q ON q.submission_id = s.id ORDER BY s.received_at DESC"""
    ).fetchall()
    return [dict(r) for r in rows]


def submission_view(conn: sqlite3.Connection, sid: str) -> dict | None:
    sub = conn.execute("SELECT * FROM submissions WHERE id=?", (sid,)).fetchone()
    if not sub:
        return None
    steps = [
        {k: r[k] for k in ("name", "status", "attempt", "started_at", "finished_at", "error")}
        for r in sorted(ledger.step_rows(conn, sid).values(), key=lambda r: ledger.STEPS.index(r["name"]))
    ]
    return {
        "submission_id": sid,
        "status": sub["status"],
        "received_at": sub["received_at"],
        "applicant_name": sub["applicant_name"],
        "files": json.loads(sub["raw_files_json"]),
        "steps": steps,
    }
