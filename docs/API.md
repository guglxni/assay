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
  "revision": 0,
  "steps": [{ "name": "intake", "status": "done", "started_at": "...", "finished_at": "...", "error": null }],
  "company": { "crustdata_company_id": 123, "name": "...", "primary_domain": "...", "resolution": { "method": "identify_domain", "confidence": 1.0, "merge_log": [] } },
  "claims": [{ "claim_id": "c1", "field": "headcount", "claimed": 120, "provenance": { "file": "proposal.pdf", "page": 1, "quote": "Total employees: 120" } }],
  "answers": [],
  "watch_events": [],
  "facts": [{ "fact_id": "f1", "claim_id": "c1", "state": "verified", "rule": 4, "confidence": 0.86, "observations": [ { "source": "crustdata", "endpoint": "/company/enrich", "field_path": "headcount.total", "value": 142, "fetched_at": "...", "snapshot_hash": "sha256:..." } ] }],
  "score": { "verified": 14, "total": 17, "materiality_weighted": 0.82 },
  "worksheet": { "rows": [{ "factor": "lives", "value": 120, "fact_id": "f1" }], "premium_inr": 1066500, "illustrative": true },
  "decision": { "outcome": "refer", "reasons": [{ "text": "...", "fact_ids": ["f3"] }], "question": { "text": "...", "fact_id": "f3", "delta_premium_inr": 54000 } },
  "artifacts": { "revision": 0, "quote_id": "q_...", "quote_letter_md": "...", "broker_email_draft": "...", "record_id": "rec_..." },
  "credits_used": 23.0
}
```

`claims` includes the original claims and all subsequent answers. `answers` lists the broker-sourced claims with their provenance. `watch_events` lists test deliveries with observation provenance and any suggestion. While a revision runs, `artifacts` still points to the most recently issued revision.

### GET /api/submissions/{id}/events
Server-Sent Events. Event types include `step_started`, `claim_added`, `observation_added`, `fact_state`, `step_done`, `step_error`, `decision`, `issued`, `broker_answer` and `watch_event`. Each `data` is JSON with `submission_id`, `step`, and a payload. The client reconnects with `Last-Event-ID` for replay.

### POST /api/submissions/{id}/answer

```json
{ "field": "headcount", "value": "120", "note": "Confirmed cover count", "fact_id": "sub_...:f3" }
```

`note` and `fact_id` are optional. When supplied, `fact_id` must identify a current fact for the field and submission. The answer becomes the current claim for a single-value field such as headcount. For a repeatable field such as office, it corrects the selected fact or adds another claim when no fact is selected. Verification still requires an independent source.

The submission must have finished its current run. A successful request records the answer, emits `broker_answer`, and queues a new revision starting at verify. Send the usual BYOK headers if needed. The response is HTTP 202.

```json
{ "submission_id": "sub_...", "revision": 1, "claim_id": "sub_...:c12", "status": "running" }
```

Read the new decision in the submission view after `issued`. The new revision receives a new quote ID and supersedes the previous quote. Prior signed records are available by record ID. The endpoint returns 404 for an unknown submission, 409 while a run is unfinished, or 422 for an invalid field value or fact ID.

### POST /api/submissions/{id}/watch/test

```json
{ "field": "headcount", "new_value": 180, "source_note": "Test delivery from watcher" }
```

Simulates a Crustdata observation for a field that identifies one current fact on a priced quote. Assay saves the observation as `watcher_test`, recomputes the fact state against the quoted claim, and estimates the illustrative annual premium if the new value is confirmed.

The response is HTTP 200 with `watch_event_id` and `suggestion`. When the absolute premium change exceeds 5 percent of the issued premium, `suggestion` contains `fact`, `old_state`, `new_state`, `old_premium`, `new_premium`, signed `delta_pct` (100 × premium change divided by issued premium) and `suggestion_text`. Otherwise `suggestion` is null. Each delivery emits `watch_event` and leaves the issued quote in effect.

The endpoint returns 404 for an unknown submission, 409 when the current revision has no priced quote, or 422 for an invalid value or a field that does not identify one current fact.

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
