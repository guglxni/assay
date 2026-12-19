# DATA_MODEL: the SQLite ledger

One file, WAL mode. Every pipeline step writes its output and marks itself done in one transaction. Timestamps are ISO 8601 UTC. JSON columns are TEXT holding canonical JSON.

```sql
CREATE TABLE submissions (
  id TEXT PRIMARY KEY,                 -- sub_<ulid>
  idempotency_key TEXT UNIQUE NOT NULL,
  received_at TEXT NOT NULL,
  status TEXT NOT NULL,                -- received | running | referred | quoted | declined | issued | failed
  applicant_name TEXT,
  applicant_domain TEXT,
  raw_files_json TEXT NOT NULL         -- file names, types, sha256 of bytes
);

CREATE TABLE steps (
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  name TEXT NOT NULL,                  -- intake | resolve | verify | compare | price | decide | issue
  status TEXT NOT NULL,                -- pending | running | done | error
  attempt INTEGER NOT NULL DEFAULT 0,
  started_at TEXT, finished_at TEXT,
  error TEXT,
  output_json TEXT,
  PRIMARY KEY (submission_id, name)
);

CREATE TABLE claims (
  id TEXT PRIMARY KEY,                 -- c_<n>
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  field TEXT NOT NULL,                 -- headcount | office | industry | founded_year | director | legal_name | sum_insured | other
  claimed_value TEXT NOT NULL,
  material INTEGER NOT NULL,           -- materiality weight 1..3 (MATH.md section 5)
  provenance_json TEXT NOT NULL,       -- {file, page, sheet, cell, quote}
  contradicts_claim_id TEXT            -- set when the submission contradicts itself
);

CREATE TABLE companies (
  crustdata_company_id INTEGER PRIMARY KEY,
  name TEXT, primary_domain TEXT,
  basic_json TEXT, fetched_at TEXT
);

CREATE TABLE resolutions (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id),
  crustdata_company_id INTEGER,        -- NULL when unresolved
  method TEXT,                         -- identify_domain | identify_name | scored | llm_tiebreak | unresolved
  confidence REAL,
  merge_log_json TEXT                  -- names and domains merged into one record, with reasons
);

CREATE TABLE observations (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL REFERENCES claims(id),
  source TEXT NOT NULL,                -- crustdata | crustdata_web | searxng | company_site | gleif
  endpoint TEXT, field_path TEXT,
  value TEXT, fetched_at TEXT NOT NULL,
  weight REAL NOT NULL, confidence REAL NOT NULL,
  snapshot_hash TEXT NOT NULL,         -- sha256 of the raw response
  support_quote TEXT                   -- for web sources: the sentence relied on
);

CREATE TABLE facts (
  id TEXT PRIMARY KEY,
  claim_id TEXT UNIQUE NOT NULL REFERENCES claims(id),
  state TEXT NOT NULL,                 -- verified | differs | unverifiable | stale | conflicting
  rule INTEGER NOT NULL,               -- which rule in MATH.md section 4 fired
  confidence REAL NOT NULL,
  best_observation_id TEXT,
  override_json TEXT                   -- underwriter override {state, reason, at}
);

CREATE TABLE cache (
  key TEXT PRIMARY KEY,                -- endpoint + normalised body
  response_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  credits_used REAL
);

CREATE TABLE quotes (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id),   -- one quote per submission, ever
  outcome TEXT NOT NULL,               -- quote | refer | decline
  worksheet_json TEXT NOT NULL,
  premium_inr INTEGER,
  rates_version TEXT, guidelines_version TEXT,
  letter_md TEXT, broker_email_md TEXT,
  question_json TEXT
);

CREATE TABLE records (
  id TEXT PRIMARY KEY,                 -- rec_<ulid>
  submission_id TEXT UNIQUE NOT NULL REFERENCES submissions(id),
  record_json TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  signature_b64 TEXT NOT NULL,
  issued_at TEXT NOT NULL
);

CREATE TABLE payments (                -- stretch
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id),
  intent_id TEXT UNIQUE NOT NULL,      -- written BEFORE the payment is sent
  status TEXT NOT NULL,                -- intent | sent | settled | failed
  network TEXT, tx_ref TEXT
);

CREATE TABLE llm_calls (               -- provider, model and prompt version on every LLM judgment (never the key)
  id INTEGER PRIMARY KEY AUTOINCREMENT, submission_id TEXT, purpose TEXT NOT NULL,
  provider TEXT, model TEXT, prompt_version TEXT NOT NULL, mode TEXT, ok INTEGER NOT NULL, error TEXT, at TEXT NOT NULL
);

CREATE TABLE events (                  -- SSE source, replayable by id (Last-Event-ID)
  id INTEGER PRIMARY KEY AUTOINCREMENT, submission_id TEXT NOT NULL, type TEXT NOT NULL, step TEXT,
  data_json TEXT NOT NULL, at TEXT NOT NULL
);

CREATE TABLE ledger_entries (          -- hash chain: entry_hash = SHA-256([prev_hash, submission_id, kind, payload_json, at])
  seq INTEGER PRIMARY KEY AUTOINCREMENT, submission_id TEXT NOT NULL, kind TEXT NOT NULL,
  payload_json TEXT NOT NULL, prev_hash TEXT NOT NULL, entry_hash TEXT NOT NULL, at TEXT NOT NULL
);

CREATE TABLE files (                   -- raw uploads, emptied (hash kept) once intake has stored claims
  submission_id TEXT NOT NULL, name TEXT NOT NULL, sha256 TEXT NOT NULL, content BLOB NOT NULL,
  PRIMARY KEY (submission_id, name)
);

CREATE TABLE credit_log (
  at TEXT NOT NULL, endpoint TEXT NOT NULL, credits REAL, status INTEGER
);
```

## The five fact states

| State | Meaning | UI badge (DESIGN.md) |
| --- | --- | --- |
| verified | A source with confidence 0.7 or more agrees within tolerance | green |
| differs | A source with confidence 0.7 or more disagrees beyond tolerance | red |
| unverifiable | No source, or only weak ones | grey |
| stale | Best source is older than the freshness window | amber |
| conflicting | Two strong sources disagree with each other | purple |

## Hash chain and audit export

Every submission has its own chain. `received`, each `step:<name>` output and the signed `record` are appended as entries; each entry stores the previous entry's hash (the first uses 64 zeros). `GET /audit/{submission_id}/export` returns the chain, the signed record, `chain_verify` (recomputes every hash) and `signature_verify` (Ed25519). Changing any stored step output breaks the chain at that entry.

## Personal data

Only aggregates are stored. An employee census sheet becomes `{headcount, age_bands, locations}` in the intake step output; rows, names and dates of birth are never written. Raw upload bytes are blanked after intake (the SHA-256 stays in `raw_files_json`).

## Idempotency and resume rules

- POST with an existing idempotency key returns the existing submission.
- `quotes.submission_id`, `records.submission_id` and `payments.submission_id` are primary or unique keys, so a second issue or payment fails at the database, not in application logic.
- On boot, every submission with a step in `running` or `pending` after a `done` step resumes from that step. Adapters read the cache first, so a resumed verify does not spend credits twice.
- A payment is recorded as `intent` before sending. On resume, an `intent` row is checked with the facilitator before any new attempt.
