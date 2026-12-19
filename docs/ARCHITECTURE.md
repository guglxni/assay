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
| verify | claims, company id | observations per claim with sources | Crustdata Enrich, Person Search, Web Search; fallbacks SearXNG, crawl4ai, GLEIF |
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
    M->>F: Crustdata web search, SearXNG, crawl4ai, GLEIF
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
  M->>L: reuse cached observations (by company id and field)
  M->>L: step verify done, continue to compare
  Note over L: quotes.submission_id is UNIQUE, so issue cannot run twice
```

## Fallback chain

```mermaid
flowchart TD
  A[Claim to verify] --> B{Crustdata has field?}
  B -- yes --> V[Observation, source crustdata]
  B -- no or error --> C{Crustdata web search finds support?}
  C -- yes --> W[Observation, source web, SAFE judgment]
  C -- no --> D{SearXNG finds support?}
  D -- yes --> W
  D -- no --> E{crawl4ai on company site?}
  E -- yes --> S[Observation, source company site]
  E -- no --> G{GLEIF for legal name or address?}
  G -- yes --> R[Observation, source registry]
  G -- no --> X[No observation: state unverifiable]
```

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
