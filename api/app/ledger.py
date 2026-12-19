"""SQLite ledger: every pipeline step's output, plus a hash chain for audit.

WAL mode, one file. Each step writes its output and marks itself done in one
transaction. Every material write also appends a ledger entry whose hash
covers the previous entry for the same submission, so tampering with any
entry breaks the chain (see docs/DATA_MODEL.md and /audit export).
"""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any

from .config import settings
from .util import canonical_json, now_iso, sha256_hex

STEPS = ["intake", "resolve", "verify", "compare", "price", "decide", "issue"]
GENESIS = "0" * 64

QUOTES_SCHEMA = """
CREATE TABLE IF NOT EXISTS quotes (
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  quote_id TEXT UNIQUE NOT NULL,
  outcome TEXT NOT NULL,
  worksheet_json TEXT NOT NULL,
  premium_inr INTEGER,
  rates_version TEXT, guidelines_version TEXT,
  letter_md TEXT, broker_email_md TEXT,
  question_json TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  superseded_by TEXT REFERENCES quotes(quote_id),
  PRIMARY KEY (submission_id, revision)
);
"""

RECORDS_SCHEMA = """
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  record_json TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  signature_b64 TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  revision INTEGER GENERATED ALWAYS AS (COALESCE(json_extract(record_json, '$.revision'), 0)),
  UNIQUE (submission_id, revision)
);
"""

SCHEMA = """
CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  received_at TEXT NOT NULL,
  status TEXT NOT NULL,
  applicant_name TEXT,
  applicant_domain TEXT,
  raw_files_json TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS files (
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  name TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  content BLOB NOT NULL,
  PRIMARY KEY (submission_id, name)
);
CREATE TABLE IF NOT EXISTS steps (
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 0,
  started_at TEXT, finished_at TEXT,
  error TEXT,
  output_json TEXT,
  PRIMARY KEY (submission_id, name)
);
CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  field TEXT NOT NULL,
  claimed_value TEXT NOT NULL,
  material INTEGER NOT NULL,
  provenance_json TEXT NOT NULL,
  contradicts_claim_id TEXT
);
CREATE TABLE IF NOT EXISTS companies (
  crustdata_company_id INTEGER PRIMARY KEY,
  name TEXT, primary_domain TEXT,
  basic_json TEXT, fetched_at TEXT
);
CREATE TABLE IF NOT EXISTS resolutions (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id),
  crustdata_company_id INTEGER,
  method TEXT,
  confidence REAL,
  merge_log_json TEXT
);
CREATE TABLE IF NOT EXISTS observations (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL REFERENCES claims(id),
  source TEXT NOT NULL,
  endpoint TEXT, field_path TEXT,
  value TEXT, fetched_at TEXT NOT NULL,
  weight REAL NOT NULL, confidence REAL NOT NULL,
  snapshot_hash TEXT NOT NULL,
  support_quote TEXT,
  url TEXT
);
CREATE TABLE IF NOT EXISTS facts (
  id TEXT PRIMARY KEY,
  claim_id TEXT UNIQUE NOT NULL REFERENCES claims(id),
  state TEXT NOT NULL,
  rule INTEGER NOT NULL,
  confidence REAL NOT NULL,
  best_observation_id TEXT,
  override_json TEXT
);
CREATE TABLE IF NOT EXISTS agent_steps (
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  claim_id TEXT NOT NULL REFERENCES claims(id),
  step INTEGER NOT NULL,
  tool TEXT NOT NULL,
  args_json TEXT NOT NULL,
  result_summary TEXT NOT NULL,
  credits REAL,
  source_url TEXT,
  ok INTEGER NOT NULL,
  error TEXT,
  at TEXT NOT NULL,
  PRIMARY KEY (submission_id, claim_id, step)
);
CREATE TABLE IF NOT EXISTS agent_claim_runs (
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  claim_id TEXT NOT NULL REFERENCES claims(id),
  revision INTEGER NOT NULL,
  stop TEXT,
  observations_json TEXT NOT NULL DEFAULT '[]',
  pending_json TEXT,
  spent REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (submission_id, claim_id)
);
CREATE TABLE IF NOT EXISTS agent_enrichment (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id),
  result_json TEXT
);
CREATE TABLE IF NOT EXISTS cache (
  key TEXT PRIMARY KEY,
  response_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  credits_used REAL
);
CREATE TABLE IF NOT EXISTS watch_events (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  payload_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id),
  intent_id TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL,
  network TEXT, tx_ref TEXT
);
CREATE TABLE IF NOT EXISTS credit_log (
  at TEXT NOT NULL, endpoint TEXT NOT NULL, credits REAL, status INTEGER
);
CREATE TABLE IF NOT EXISTS llm_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT,
  purpose TEXT NOT NULL,
  provider TEXT, model TEXT, prompt_version TEXT NOT NULL,
  mode TEXT, ok INTEGER NOT NULL, error TEXT, at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT NOT NULL,
  type TEXT NOT NULL,
  step TEXT,
  data_json TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ledger_entries (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_events_sub ON events(submission_id, id);
CREATE INDEX IF NOT EXISTS ix_entries_sub ON ledger_entries(submission_id, seq);
CREATE INDEX IF NOT EXISTS ix_watch_events_sub ON watch_events(submission_id);
""" + QUOTES_SCHEMA + RECORDS_SCHEMA

_local = threading.local()
# The chaos runner points one task at its own database without touching the live worker.
db_override: ContextVar[str | None] = ContextVar("db_override", default=None)


def connect(path: str | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect(path or settings.db_path, isolation_level=None, check_same_thread=False, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=30000")
    conn.executescript(SCHEMA)
    _migrate_revisions(conn)
    return conn


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}


def _migrate_revisions(conn: sqlite3.Connection) -> None:
    if {"revision", "superseded_by"} <= _columns(conn, "quotes"):
        return
    with tx(conn):
        if "revision" not in _columns(conn, "submissions"):
            conn.execute("ALTER TABLE submissions ADD COLUMN revision INTEGER NOT NULL DEFAULT 0")
        if "superseded_by" not in _columns(conn, "quotes"):
            conn.execute("ALTER TABLE quotes ADD COLUMN superseded_by TEXT REFERENCES quotes(quote_id)")
        if "revision" in _columns(conn, "quotes"):
            return
        # Rebuild the two tables to change their unique keys. Copy signed JSON and signatures verbatim.
        conn.execute("ALTER TABLE quotes RENAME TO quotes_legacy")
        conn.execute(QUOTES_SCHEMA)
        quote_columns = ("submission_id, quote_id, outcome, worksheet_json, premium_inr, rates_version, "
                         "guidelines_version, letter_md, broker_email_md, question_json, superseded_by")
        conn.execute(f"INSERT INTO quotes ({quote_columns}) SELECT {quote_columns} FROM quotes_legacy")
        conn.execute("DROP TABLE quotes_legacy")
        conn.execute("ALTER TABLE records RENAME TO records_legacy")
        conn.execute(RECORDS_SCHEMA)
        conn.execute("INSERT INTO records SELECT * FROM records_legacy")
        conn.execute("DROP TABLE records_legacy")


def db() -> sqlite3.Connection:
    """One connection per thread, re-opened if the configured path changes (tests)."""
    path = db_override.get() or settings.db_path
    conns = getattr(_local, "conns", None)
    if conns is None:
        conns = _local.conns = {}
    conn = conns.get(path)
    if conn is None:
        conn = conns[path] = connect(path)
    return conn


def reset_connection() -> None:
    for conn in (getattr(_local, "conns", None) or {}).values():
        conn.close()
    _local.conns = {}


@contextmanager
def tx(conn: sqlite3.Connection | None = None) -> Iterator[sqlite3.Connection]:
    """One write transaction. Nested use joins the outer transaction."""
    conn = conn or db()
    if conn.in_transaction:
        yield conn
        return
    conn.execute("BEGIN IMMEDIATE")
    try:
        yield conn
        conn.execute("COMMIT")
    except BaseException:
        conn.execute("ROLLBACK")
        raise


# ---------- hash chain ----------

def entry_hash(prev_hash: str, submission_id: str, kind: str, payload_json: str, at: str) -> str:
    return sha256_hex(canonical_json([prev_hash, submission_id, kind, payload_json, at]))


def append_entry(conn: sqlite3.Connection, submission_id: str, kind: str, payload: Any) -> str:
    row = conn.execute(
        "SELECT entry_hash FROM ledger_entries WHERE submission_id=? ORDER BY seq DESC LIMIT 1", (submission_id,)
    ).fetchone()
    prev = row["entry_hash"] if row else GENESIS
    payload_json = canonical_json(payload)
    at = now_iso()
    h = entry_hash(prev, submission_id, kind, payload_json, at)
    conn.execute(
        "INSERT INTO ledger_entries(submission_id, kind, payload_json, prev_hash, entry_hash, at) VALUES (?,?,?,?,?,?)",
        (submission_id, kind, payload_json, prev, h, at),
    )
    return h


def chain(conn: sqlite3.Connection, submission_id: str) -> list[dict]:
    rows = conn.execute(
        "SELECT seq, kind, payload_json, prev_hash, entry_hash, at FROM ledger_entries WHERE submission_id=? ORDER BY seq",
        (submission_id,),
    ).fetchall()
    return [dict(r) for r in rows]


def verify_chain(entries: list[dict], submission_id: str) -> dict:
    prev = GENESIS
    for e in entries:
        if e["prev_hash"] != prev:
            return {"valid": False, "broken_at_seq": e["seq"], "reason": "prev_hash does not match previous entry"}
        if entry_hash(prev, submission_id, e["kind"], e["payload_json"], e["at"]) != e["entry_hash"]:
            return {"valid": False, "broken_at_seq": e["seq"], "reason": "entry content does not match its hash"}
        prev = e["entry_hash"]
    return {"valid": True, "entries": len(entries), "head": prev}


# ---------- events (SSE source, replayable by id) ----------

def emit(conn: sqlite3.Connection, submission_id: str, type_: str, step: str | None, data: dict) -> None:
    conn.execute(
        "INSERT INTO events(submission_id, type, step, data_json, at) VALUES (?,?,?,?,?)",
        (submission_id, type_, step, json.dumps(data, default=str), now_iso()),
    )


def events_after(conn: sqlite3.Connection, submission_id: str, after_id: int) -> list[sqlite3.Row]:
    return conn.execute(
        "SELECT * FROM events WHERE submission_id=? AND id>? ORDER BY id", (submission_id, after_id)
    ).fetchall()


# ---------- steps ----------

def init_steps(conn: sqlite3.Connection, submission_id: str) -> None:
    for name in STEPS:
        conn.execute(
            "INSERT OR IGNORE INTO steps(submission_id, name, status) VALUES (?,?, 'pending')", (submission_id, name)
        )


def step_rows(conn: sqlite3.Connection, submission_id: str) -> dict[str, sqlite3.Row]:
    rows = conn.execute("SELECT * FROM steps WHERE submission_id=?", (submission_id,)).fetchall()
    return {r["name"]: r for r in rows}


def step_output(conn: sqlite3.Connection, submission_id: str, name: str) -> dict:
    row = conn.execute(
        "SELECT output_json FROM steps WHERE submission_id=? AND name=? AND status='done'", (submission_id, name)
    ).fetchone()
    return json.loads(row["output_json"]) if row and row["output_json"] else {}


def unfinished_submissions(conn: sqlite3.Connection) -> list[str]:
    """Submissions with a step still pending or running (not error: errors wait for an explicit resume)."""
    rows = conn.execute(
        """SELECT DISTINCT s.submission_id FROM steps s
           WHERE s.status IN ('pending','running')
           AND NOT EXISTS (SELECT 1 FROM steps e WHERE e.submission_id=s.submission_id AND e.status='error')"""
    ).fetchall()
    return [r["submission_id"] for r in rows]
