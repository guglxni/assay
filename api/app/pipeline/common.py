"""Shared reads of the ledger for the later steps."""

from __future__ import annotations

import json
import sqlite3


def facts_with_evidence(conn: sqlite3.Connection, sid: str) -> list[dict]:
    rows = conn.execute(
        """SELECT f.id AS fact_id, f.state, f.rule, f.confidence, f.override_json, c.id AS claim_id, c.field,
                  c.claimed_value, c.material, c.provenance_json, c.contradicts_claim_id,
                  o.source, o.endpoint, o.field_path, o.value AS observed, o.fetched_at, o.snapshot_hash,
                  o.support_quote, o.url
           FROM facts f JOIN claims c ON c.id = f.claim_id
           LEFT JOIN observations o ON o.id = f.best_observation_id
           WHERE c.submission_id = ? ORDER BY c.rowid""", (sid,)).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["provenance"] = json.loads(d.pop("provenance_json"))
        ov = json.loads(d["override_json"]) if d.get("override_json") else None
        if ov:
            d["state_before_override"] = d["state"]
            d["state"] = ov["state"]
        out.append(d)
    return out


def evidence(f: dict) -> dict:
    """The slice of a fact that goes into a decision record next to a fired rule."""
    return {k: f.get(k) for k in ("fact_id", "field", "claimed_value", "observed", "state", "rule", "confidence",
                                  "source", "endpoint", "field_path", "fetched_at", "snapshot_hash", "url")}


def claim_values(conn: sqlite3.Connection, sid: str, field: str) -> list[str]:
    return [r["claimed_value"] for r in conn.execute(
        "SELECT claimed_value FROM claims WHERE submission_id=? AND field=?", (sid, field)).fetchall()]
