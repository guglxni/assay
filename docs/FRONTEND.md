# FRONTEND: Next.js app (web/)

## Setup

```bash
npx create-next-app@latest web --ts --tailwind --app --eslint
cd web
# add shadcn/ui following https://ui.shadcn.com/docs, then add:
# table badge card tabs sheet dialog progress tooltip button textarea alert skeleton
```

`NEXT_PUBLIC_API_URL=http://localhost:8000` in `web/.env.local`. The frontend never holds the Crustdata key. The only key it ever holds is the user's own LLM key, in sessionStorage (see Settings panel).

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Submissions list: applicant, status, decision, premium, verified N of M, created time; "New submission" button |
| `/new` | Drop zone for files plus a textarea for pasted email text; a "Try a company" box that builds a one-line submission from a typed name (for the judge's unseen company) |
| `/s/[id]` | Run view: pipeline progress across the seven steps, live via SSE, then tabs: Evidence, Pricing, Decision, Record |
| `/s/[id]/letter` | Printable quote letter |
| `/chaos` | Failure tests: run button and pass table |
| `/verify` | Paste a record and signature, see valid or invalid |

## Settings panel (bring your own LLM key)

A gear button in the header opens a Sheet:

- **Provider and model**: a text field for the LiteLLM `provider/model` string with suggestions (for example `openai/gpt-4o-mini`, `anthropic/claude-...`, `gemini/gemini-...`, `groq/...`).
- **API key**: a password field. Stored in `sessionStorage` only, never localStorage or cookies; cleared with a "Forget key" button or when the tab closes.
- **Status line**: "Using your key (openai/gpt-4o-mini)" or "Using the server default" or "No LLM configured".
- Every API call adds `X-Assay-LLM-Model` and `X-Assay-LLM-Key` headers when set (one `apiFetch` helper). The SSE stream needs no key.
- If a run stops with "LLM key needed" or "LLM key rejected by provider", the run view links to the Settings panel and offers Resume.

## The underwriter evidence board (Evidence tab)

The screen that earns the Facts points.

| Column | Content |
| --- | --- |
| Claim | Field and claimed value, with a provenance chip (file, page or cell). Hover shows the quote from the document |
| Observed | Best observed value, or "Could not verify" |
| State | FactStateBadge with icon and word |
| Source | Source name and fetch time, e.g. "Crustdata, 19 Dec 2026, 12:04"; fallback sources show an Alert icon "web-verified, lower confidence" |
| Confidence | 0.00 to 1.00 with a tooltip showing weight × freshness |
| Action | "View source" opens a Sheet with the raw JSON field path or the quoted web sentence and its URL; "Override" opens a Dialog that requires a reason and logs it |

Above the table: the company card (name, Crustdata id, domain, how it was resolved, merge log) and the score line "Verified 14 of 17 claims, materiality-weighted 0.82".

Rows for contradictions inside the submission show both claimed values side by side.

## Pricing tab

Worksheet table, one row per factor (lives, base rate, industry, location, size, uncertainty loading, expense loading), each with value, the fact id it depends on, and an "Illustrative rate" tag. Final premium in Indian format.

## Decision tab

Large banner: Quote, Refer or Decline. Reasons list, each linked to fact ids (clicking scrolls to the row). For Refer: "The one question" card with the expected premium change and the drafted broker email (Copy button; never sends). For the stretch: "Pay premium on testnet" button only after Quote.

## Record tab

Canonical JSON (collapsible), SHA-256, signature, and a "Verify" button calling `POST /api/records/verify`.

## Run view progress

Seven steps (Read submission, Find company, Check claims, Compare, Price, Decide, Issue). Each shows spinner, done tick, or error with the reason ("Crustdata timed out, used cached data from 11:52"). If the page reloads, it re-fetches `GET /api/submissions/{id}` and reconnects SSE with Last-Event-ID.

## Chaos page

Button "Run failure tests". Table: case, what was injected, expected behaviour, result (pass or fail), detail. Plus a "Kill and resume" demo control that calls a backend test hook to stop the worker mid-verify, then `POST /resume`, and shows the same quote id afterwards.

## State management

- Server state through SWR or React Query keyed by submission id; SSE events patch the cache.
- No global client store needed.
- All money formatting in one helper; all dates shown in IST with the date.

## Components to write

`SettingsSheet`, `FactStateBadge`, `ProvenanceChip`, `SourceSheet`, `OverrideDialog`, `EvidenceTable`, `ScoreLine`, `CompanyCard`, `PipelineProgress`, `WorksheetTable`, `DecisionBanner`, `QuestionCard`, `RecordPanel`, `ChaosTable`, `DropZone`.
