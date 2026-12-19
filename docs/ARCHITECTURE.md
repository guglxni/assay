# ARCHITECTURE: Assay

## Diagram

```mermaid
flowchart LR
  Broker["Broker files or pasted text"] --> Web["Next.js web app"]
  Web -->|"Submit with optional BYOK headers"| API["FastAPI validation and idempotency"]
  API --> Intake

  subgraph Pipeline["Underwriting pipeline"]
    Intake["Intake: extract claims"] --> Resolve["Resolve: find one company"]
    Resolve --> Verify["Verify: collect observations"]
    Verify --> Compare["Compare: assign five fact states"]
    Compare --> Price["Price: build illustrative worksheet"]
    Price --> Decide["Decide: quote, refer or decline"]
    Decide --> Issue["Issue: letter, signed record and broker draft"]
  end

  Resolve -.->|"Identify"| Crustdata["Crustdata API"]
  Verify -.->|"Primary evidence"| Crustdata
  Crustdata -.->|"Gaps or errors"| Fallbacks["In order: Crustdata Web Search, SearXNG, company site, GLEIF"]
  API -->|"Use BYOK or server default"| LLM["LiteLLM adapter"]
  LLM <-->|"Extraction, evidence judgments and writing"| Pipeline
  Pipeline <-->|"Persist each step and resume"| Ledger[("SQLite ledger with per-submission hash chain")]
  Ledger --> SSE["FastAPI Server-Sent Events"]
  SSE -->|"Stream progress to browser"| Web
```

## Layers

### Frontend (web/)

Next.js App Router, TypeScript, Tailwind, shadcn/ui. It never calls Crustdata or the LLM directly. A Settings panel lets the user pick a LiteLLM `provider/model` and paste their own LLM key; both live only in the browser's sessionStorage and are sent on each API request in the `X-Assay-LLM-Model` and `X-Assay-LLM-Key` headers. It posts submissions, opens an EventSource on `/api/submissions/{id}/events`, and renders the ledger state. Details in FRONTEND.md and DESIGN.md.

### Middleware (api/app/main.py)

- Validates uploads (size limit, allowed types: .eml, .pdf, .xlsx, .csv, .txt).
- Computes the idempotency key: SHA-256 of the normalised submission bytes plus the email Message-ID if present. A repeat POST returns the existing submission id.
- Orchestrator: a single async worker loop. For a submission it reads the first step not marked done in the ledger and runs it. On process start it scans for submissions with unfinished steps and resumes them. This is the crash-resume.
- Publishes step events (started, fact_added, fact_state, step_done, error) to an in-process queue that feeds SSE.
- Reads the BYOK headers into a request-scoped `LLMConfig` held in memory for the run of that submission only. It is never persisted, so a resume after a crash uses the server default (`LLM_MODEL` / `LLM_API_KEY`) if set, or stops the LLM step with "LLM key needed" until the user resumes from the browser with their key.
- Exposes the chaos runner and the fault-injection flag.

### Backend (api/app/pipeline, adapters, math, ledger)

Pipeline steps are pure functions of ledger input to ledger output, plus adapter calls:

| Step | Input | Output | Adapters |
| --- | --- | --- | --- |
| intake | raw files | claims with provenance, contradictions | docling (OCR: RapidOCR PP-OCRv6 on onnxruntime, Tesseract fallback), LLM (structured output) |
| resolve | applicant name, domain, city | one company record or unresolved, merge log | Crustdata Identify (free), RapidFuzz, LLM tie-break |
| verify | claims, company id | observations with provenance and per-claim tool traces | Crustdata Identify, Enrich, Job Search, Web Search and Web Fetch, SearXNG, company site, GLEIF |
| compare | claims, observations | fact states, confidence, FActScore line | app/math |
| price | verified exposure, modifiers | premium worksheet | app/math/pricing, rates.yaml |
| decide | states, worksheet, guidelines | quote, refer or decline; the one question | guidelines.yaml, LLM writes reasons only |
| issue | decision | quote letter, broker draft, signed record | cryptography (Ed25519) |

### LLM adapter (api/app/adapters/llm.py)

The only module that imports `litellm`. One call, `complete_json(prompt, schema, config)`:

1. Resolve the config: the request's BYOK model and key, else the server default, else raise `LLMNotConfigured` (a visible step error, not a crash).
2. If `litellm.supports_response_schema(model)` is true, pass `response_format` with the Pydantic model's JSON schema; otherwise request JSON mode and validate with Pydantic, with one repair retry that sends the validation error back.
3. Provider errors and timeouts go through the same tenacity retry and fault-injection path as the other adapters (`llm_bad_key`, `llm_timeout`). Auth errors are not retried.
4. Every result is returned with `{provider, model, prompt_version}` for the ledger. The key is passed as `api_key` and scrubbed from any exception text before it is logged or stored.

## End-to-end sequence

```mermaid
sequenceDiagram
  participant U as Underwriter (web)
  participant M as Middleware
  participant L as Ledger
  participant C as Crustdata
  participant F as Fallbacks
  participant LLM as LLM
  U->>M: POST /api/submissions (files)
  M->>M: idempotency key
  M->>L: insert submission (status received) or return existing id
  M-->>U: 202 {submission_id}
  U->>M: GET /api/submissions/{id}/events (SSE)
  M->>LLM: extract claims (structured)
  M->>L: claims + provenance, step intake done
  M->>C: POST /company/identify (name), (domain)
  M->>L: company record or unresolved, step resolve done
  M->>C: POST /company/enrich (headcount, locations, taxonomy, ...)
  alt Crustdata gap or failure
    M->>F: Bounded tool selection or fixed lookup
  end
  M->>L: observations with provenance, step verify done
  M->>M: states, confidence, FActScore
  M->>M: price on verified exposure
  M->>M: decide against guidelines
  M->>LLM: write reasons and broker question
  M->>L: quote, signed record, step issue done
  M-->>U: events stream each step
```

## Crash-resume sequence

```mermaid
sequenceDiagram
  participant M as Middleware
  participant L as Ledger
  M->>L: step verify started
  Note over M: process killed
  M->>L: on boot: find steps not done
  L-->>M: submission 42 at verify
  M->>L: load completed tool steps, evidence, and remaining budget
  M->>L: step verify done, continue to compare
  Note over L: quotes.submission_id is UNIQUE, so issue cannot run twice
```

## Verification

The verifier checks `litellm.supports_function_calling(model=...)` for the current BYOK or server model. A supported model can select one read-only tool at a time. An unsupported model, missing LLM configuration, or offline/demo mode uses the fixed Enrich and fallback chain.

```mermaid
flowchart TD
  C[Claim and resolved company] --> E[Shared Crustdata Enrich]
  E --> M{Existing math settles claim?}
  M -- yes --> O[Commit observations for compare]
  M -- no --> P[LiteLLM selects an available tool]
  P --> B{Valid arguments and within limits?}
  B -- no --> T[Save stop reason]
  B -- yes --> A[Persist intent and call adapter]
  A --> L[Checkpoint trace, evidence and budget in one transaction]
  L --> M
  T --> O
```

Enrich is shared by all claims and reused on restart and broker answer revisions. Direct crawling uses fixed paths on the resolved company domain, pins a public address for TLS, and follows no redirects. Crustdata Web Fetch uses the same domain and path restrictions. SAFE judgments on web results need a verbatim quote and a value present in that quote before the verifier records an observation.

Each tool completion is a SQLite transaction that stores the public `agent_steps` row, observations staged for Compare, and budget progress. A restart loads completed steps and resumes the loop. An in-flight lookup with an unknown outcome is charged against the local allowance and marked interrupted, so it is never dispatched again automatically. The planner sees redacted claim context and previous tool summaries. Provider transcripts and BYOK keys remain out of checkpoints. If the process restarts without an eligible model, it keeps completed evidence and stops that checkpoint with `no_tools`.

`GET /api/submissions/{id}` exposes `trace` and `trace_stop` on each fact for the current revision. Fixed-mode verifiable facts return an empty trace and `no_tools`. The fixed fallback order is Crustdata Web Search, SearXNG, company site, then GLEIF.

## Compliance layer

- **Rule provenance**: decide records every `guidelines.yaml` rule ID that fired (for example `R-CONTRA-01`, `D-UNRES-01`) with the facts, sources, field paths and snapshot hashes behind it. The list goes into the signed record.
- **Tamper evidence**: the ledger is hash-chained per submission; `GET /audit/{id}/export` returns the chain, the signature and a verify result.
- **PII minimisation**: intake runs Microsoft Presidio (small spaCy model) over document text for person names, contact details and Indian ID numbers (place names allow-listed), and aggregates census sheets; raw bytes are blanked after intake.
- **LLM provenance**: every LLM judgment is stored with provider, model, prompt version and mode (`llm_calls`), and copied into the record.
- **Prohibited factors**: `guidelines.yaml` lists factors that may never rate a policy; pricing refuses any of them.

## Where state lives

All state is in one SQLite file (WAL mode). The signing key is a file outside the repo. The frontend holds no state beyond the current view. See DATA_MODEL.md.

## Why this shape (for the README)

- Deterministic numbers in code and words from the LLM keep prices explainable and repeatable.
- A ledger-first pipeline gives crash-resume and idempotency for free, which the judges ask for ("never sends or pays twice").
- Adapters behind one interface make the fallback chain and fault injection one place to change.
