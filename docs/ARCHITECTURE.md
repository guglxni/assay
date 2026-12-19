# ARCHITECTURE: Assay

## Layers

```mermaid
flowchart LR
  subgraph FE[Frontend: Next.js]
    Inbox[Submissions list] --> Run[Run view with live steps]
    Run --> Board[Underwriter evidence board]
    Board --> Quote[Quote letter and decision record]
    Chaos[Failure tests page]
  end
  subgraph MW[Middleware: FastAPI]
    Routes[REST routes] --> Idem[Idempotency key check]
    Idem --> Orch[Orchestrator: runs next pending step]
    Orch --> SSE[SSE event stream]
  end
  subgraph BE[Backend: pipeline and adapters]
    Intake --> Resolve --> Verify --> Compare --> Price --> Decide --> Issue
    Verify --> Adapters
    Adapters[Crustdata, web search, SearXNG, crawl4ai, GLEIF, LLM]
    Ledger[(SQLite ledger)]
  end
  FE -- HTTP and SSE --> MW
  Orch --> Intake
  Intake & Resolve & Verify & Compare & Price & Decide & Issue <--> Ledger
```

### Frontend (web/)

Next.js App Router, TypeScript, Tailwind, shadcn/ui. It never calls Crustdata or the LLM directly. It posts submissions, opens an EventSource on `/api/submissions/{id}/events`, and renders the ledger state. Details in FRONTEND.md and DESIGN.md.

### Middleware (api/app/main.py)

- Validates uploads (size limit, allowed types: .eml, .pdf, .xlsx, .csv, .txt).
- Computes the idempotency key: SHA-256 of the normalised submission bytes plus the email Message-ID if present. A repeat POST returns the existing submission id.
- Orchestrator: a single async worker loop. For a submission it reads the first step not marked done in the ledger and runs it. On process start it scans for submissions with unfinished steps and resumes them. This is the crash-resume.
- Publishes step events (started, fact_added, fact_state, step_done, error) to an in-process queue that feeds SSE.
- Exposes the chaos runner and the fault-injection flag.

### Backend (api/app/pipeline, adapters, math, ledger)

Pipeline steps are pure functions of ledger input to ledger output, plus adapter calls:

| Step | Input | Output | Adapters |
| --- | --- | --- | --- |
| intake | raw files | claims with provenance, contradictions | docling, LLM (structured output) |
| resolve | applicant name, domain, city | one company record or unresolved, merge log | Crustdata Identify (free), RapidFuzz, LLM tie-break |
| verify | claims, company id | observations per claim with sources | Crustdata Enrich, Person Search, Web Search; fallbacks SearXNG, crawl4ai, GLEIF |
| compare | claims, observations | fact states, confidence, FActScore line | app/math |
| price | verified exposure, modifiers | premium worksheet | app/math/pricing, rates.yaml |
| decide | states, worksheet, guidelines | quote, refer or decline; the one question | guidelines.yaml, LLM writes reasons only |
| issue | decision | quote letter, broker draft, signed record | cryptography (Ed25519) |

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

## Where state lives

All state is in one SQLite file (WAL mode). The signing key is a file outside the repo. The frontend holds no state beyond the current view. See DATA_MODEL.md.

## Why this shape (for the README)

- Deterministic numbers in code and words from the LLM keep prices explainable and repeatable.
- A ledger-first pipeline gives crash-resume and idempotency for free, which the judges ask for ("never sends or pays twice").
- Adapters behind one interface make the fallback chain and fault injection one place to change.
