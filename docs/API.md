# API: internal endpoints (FastAPI)

Base: `http://localhost:8000`. All bodies JSON unless noted. Pydantic models live in `api/app/models.py`.

## Submissions

### POST /api/submissions
Multipart upload: `files[]` (.eml, .pdf, .xlsx, .csv, .txt) and optional `text`. Header `Idempotency-Key` optional; if absent the server computes one (ARCHITECTURE.md).

Response 202 (new) or 200 (existing):
```json
{ "submission_id": "sub_01H...", "idempotency_key": "sha256:...", "status": "received", "existing": false }
```

### GET /api/submissions
List with status, applicant name, decision, created_at.

### GET /api/submissions/{id}
Full ledger view:
```json
{
  "submission_id": "sub_...",
  "status": "issued",
  "steps": [{ "name": "intake", "status": "done", "started_at": "...", "finished_at": "...", "error": null }],
  "company": { "crustdata_company_id": 123, "name": "...", "primary_domain": "...", "resolution": { "method": "identify_domain", "confidence": 1.0, "merge_log": [] } },
  "claims": [{ "claim_id": "c1", "field": "headcount", "claimed": 120, "provenance": { "file": "proposal.pdf", "page": 1, "quote": "Total employees: 120" } }],
  "facts": [{ "fact_id": "f1", "claim_id": "c1", "state": "verified", "rule": 4, "confidence": 0.86, "observations": [ { "source": "crustdata", "endpoint": "/company/enrich", "field_path": "headcount.total", "value": 142, "fetched_at": "...", "snapshot_hash": "sha256:..." } ] }],
  "score": { "verified": 14, "total": 17, "materiality_weighted": 0.82 },
  "worksheet": { "rows": [{ "factor": "lives", "value": 120, "fact_id": "f1" }], "premium_inr": 1066500, "illustrative": true },
  "decision": { "outcome": "refer", "reasons": [{ "text": "...", "fact_ids": ["f3"] }], "question": { "text": "...", "fact_id": "f3", "delta_premium_inr": 54000 } },
  "artifacts": { "quote_letter_md": "...", "broker_email_draft": "...", "record_id": "rec_..." },
  "credits_used": 23.0
}
```

### GET /api/submissions/{id}/events
Server-Sent Events. Event types: `step_started`, `claim_added`, `observation_added`, `fact_state`, `step_done`, `step_error`, `decision`, `issued`. Each `data` is JSON with `submission_id`, `step`, and a payload. The client reconnects with `Last-Event-ID`; the server replays from the ledger.

### POST /api/submissions/{id}/answer
Body `{ "fact_id": "f3", "answer": "Third office is in Nagpur, 22 staff" }`. Adds a broker-sourced claim, re-runs from verify. Returns the new decision. (Should, not must.)

### POST /api/submissions/{id}/resume
Forces the orchestrator to pick up unfinished steps (used in the crash demo; resume also runs on boot).

## Records

### GET /api/records/{record_id}
The canonical JSON record and its signature (base64).

### POST /api/records/verify
Body: the record JSON and signature. Response `{ "valid": true }`.

## Chaos and health

### POST /api/chaos/run
Runs the eight failure cases (TESTING.md) against fixture submissions with faults injected. Response:
```json
{ "results": [{ "case": "crustdata_timeout", "passed": true, "detail": "served from cache, fact marked stale" }], "passed": 8, "total": 8 }
```

### GET /api/health
`{ "ok": true, "crustdata": "ok", "searxng": "unreachable", "credits_remaining": 14876 }` (credits from free `GET /account/credits`).

## Watcher (should)

### POST /api/webhooks/crustdata
Receives Crustdata watch deliveries. Verify `x-crustdata-signature` (HMAC-SHA256 over timestamp and raw body, keyed by the API key, per Crustdata's watcher docs). Maps changes to bound submissions and creates a mid-term change suggestion.
