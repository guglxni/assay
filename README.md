<div align="center">

<a href="https://assay-web.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io"><img src="docs/assets/banner.png" alt="Assay: every broker claim, checked before you price it" width="100%"></a>

<br>
<br>

<img src="docs/assets/logo.svg" alt="Assay logo" width="72">

# Assay

**An underwriting agent that checks every claim in a broker submission against live company data, prices group health cover on what it could verify, and signs the decision it made.**

[![CI](https://img.shields.io/github/actions/workflow/status/guglxni/assay/ci.yml?branch=main&label=CI&logo=githubactions&logoColor=white)](https://github.com/guglxni/assay/actions/workflows/ci.yml)
[![Deploy](https://img.shields.io/github/actions/workflow/status/guglxni/assay/deploy.yml?branch=main&label=deploy%20to%20Azure&logo=microsoftazure&logoColor=white)](https://github.com/guglxni/assay/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-0E5A4A.svg)](LICENSE)
[![Live](https://img.shields.io/badge/live-Azure%20Central%20India-0E5A4A?logo=microsoftazure&logoColor=white)](https://assay-web.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io)
[![MCP](https://img.shields.io/badge/MCP-streamable%20HTTP-121417)](#connect-an-ai-agent-over-mcp)
<br>
[![Python](https://img.shields.io/badge/python-3.11%2B-3776AB?logo=python&logoColor=white)](api/)
[![FastAPI](https://img.shields.io/badge/FastAPI-SSE-009688?logo=fastapi&logoColor=white)](api/app/main.py)
[![Next.js](https://img.shields.io/badge/Next.js-App%20Router-000000?logo=nextdotjs&logoColor=white)](web/)
[![Tailwind](https://img.shields.io/badge/Tailwind-v4-06B6D4?logo=tailwindcss&logoColor=white)](web/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL%20ledger-003B57?logo=sqlite&logoColor=white)](api/app/ledger.py)
[![LiteLLM](https://img.shields.io/badge/LLM-any%20via%20LiteLLM-6EE7B7)](api/app/adapters/llm.py)
[![Crustdata](https://img.shields.io/badge/data-Crustdata-0E5A4A)](https://crustdata.com)

[**Open the live app**](https://assay-web.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io) ·
[API docs](https://assay-api.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io/docs) ·
[For agents](https://assay-web.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io/agents) ·
[Architecture](docs/ARCHITECTURE.md) ·
[Build log](NOTES.md)

<sub>ContextCon Build · Underwriting + Messy data · Bengaluru, 19 December 2026 · Every rate is <b>ILLUSTRATIVE</b></sub>

</div>

---

## Contents

- [Why Assay](#why-assay)
- [What it does](#what-it-does)
- [Screens](#screens)
- [How it works](#how-it-works)
  - [System architecture](#system-architecture)
  - [One submission, end to end](#one-submission-end-to-end)
  - [The agentic verifier](#the-agentic-verifier)
  - [Fact states](#fact-states)
  - [Decisions](#decisions)
  - [Persist, then act](#persist-then-act)
- [Live Crustdata results](#live-crustdata-results)
- [Connect an AI agent over MCP](#connect-an-ai-agent-over-mcp)
- [Compliance and audit](#compliance-and-audit)
- [Robustness: the chaos suite](#robustness-the-chaos-suite)
- [Deployment](#deployment)
- [Quick start](#quick-start)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Documentation](#documentation)
- [Credits and license](#credits-and-license)

## Why Assay

A broker sends an insurer a group health submission for a 120-person company: an email, a scanned proposal form and a spreadsheet of offices. Today an underwriter reads it by hand, trusts the headcount and the office list, and prices from there. When the headcount is wrong, the premium is wrong. When an office does not exist, the exposure is wrong. When the documents disagree, someone has to notice.

Assay does that reading and checking in a couple of minutes, and it shows its work. Every number in its answer points back to a line in a document and to a source that confirmed or contradicted it, with the time that source was fetched. When nothing confirms a claim, Assay says so. It never fills a gap with a guess.

## What it does

| | |
| --- | --- |
| **Reads messy submissions** | `.eml`, PDF proposal forms (scanned too), spreadsheets and pasted text. docling parses them; RapidOCR (PP-OCRv6 on onnxruntime, CPU only) reads scans, with Tesseract as a fallback. Every claim keeps its file, page or row. |
| **Resolves one company** | Crustdata Identify plus fuzzy matching on name, domain and city, with a logged merge decision. Trading names resolve to the legal entity. |
| **Verifies with an agent** | A bounded tool-calling agent picks lookups per claim across Crustdata (enrich, jobs, web search, web fetch), SearXNG, crawl4ai and GLEIF. At most 6 steps and a credit budget per claim. Every step is saved. |
| **Assigns five fact states in code** | Verified, differs, unverifiable, stale or conflicting, from written rules and tolerances. The model never sets a state. |
| **Prices on verified exposure** | An illustrative rate table (`rates.yaml`) with modifiers. The model never writes a number. |
| **Decides against guidelines** | Quote, refer or decline from `guidelines.yaml`, including sanctions screening against OpenSanctions. |
| **Issues a signed record** | A quote letter, an Ed25519-signed decision record, an audit export of the hash chain, and one drafted question to the broker when one answer would change the result. |
| **Serves agents** | An MCP server at `/mcp` exposes `verify_company_claims`, `get_quote` and `audit_export`. |
| **Survives failure** | Every step is persisted before the next starts. A crash resumes where it stopped; a duplicate submit returns the same quote id. |
| **Bring your own model** | Any LiteLLM `provider/model` and key, set in the browser and never stored by the server. |

## Screens

All captured from the live deployment on Azure.

<table>
<tr>
<td width="50%"><img src="docs/assets/run.png" alt="Underwriting run: pipeline, decision and illustrative premium"><br><sub><b>Underwriting run.</b> Seven steps, decision, illustrative premium and Crustdata credits used.</sub></td>
<td width="50%"><img src="docs/assets/evidence.png" alt="Evidence board with sources, fetch times and the search trace"><br><sub><b>Evidence board.</b> Claimed vs observed, state, source, fetch time, confidence and the agent's search trace.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/assets/dashboard.png" alt="Submissions dashboard"><br><sub><b>Submissions.</b> Every run, its decision and its source health, with a guided tour on first visit.</sub></td>
<td width="50%"><img src="docs/assets/agents.png" alt="For agents page with MCP setup"><br><sub><b>For agents.</b> Copy-paste MCP setup for Claude Code, Cursor and other clients.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/assets/new.png" alt="New submission form"><br><sub><b>New submission.</b> Drop broker files, paste text or type a company name.</sub></td>
<td width="50%"><img src="docs/assets/features.png" alt="Landing page features"><br><sub><b>Landing.</b> What the agent does, in the product's own words.</sub></td>
</tr>
</table>

## How it works

### System architecture

![Assay system architecture](docs/diagrams/system.png)

<sub>Source: [`docs/diagrams/system.mmd`](docs/diagrams/system.mmd), rendered with Mermaid CLI.</sub>

The web app and the MCP server are two front doors to the same FastAPI service and the same seven steps. Every step reads its input from the SQLite ledger and writes its output back in one transaction. The LLM sits beside the pipeline, not inside its decisions: it extracts claims, chooses the agent's next tool and writes the words. States, prices, thresholds and decisions are computed in [`api/app/math/`](api/app/math/).

### One submission, end to end

![Submission lifecycle sequence](docs/diagrams/lifecycle.png)

| Step | Input | Output | Uses |
| --- | --- | --- | --- |
| 1 Intake | raw files | claims with provenance, contradictions | docling, RapidOCR, Presidio, LLM (structured output) |
| 2 Resolve | name, domain, city | one company record or unresolved, merge log | Crustdata Identify, RapidFuzz, LLM tie-break |
| 3 Verify | claims, company id | observations and a per-claim search trace | agent over Crustdata, SearXNG, crawl4ai, GLEIF |
| 4 Compare | claims, observations | fact states, confidence, weighted score | `app/math/states.py`, `confidence.py` |
| 5 Price | verified exposure | illustrative premium worksheet | `app/math/pricing.py`, `rates.yaml` |
| 6 Decide | states, worksheet | quote, refer or decline; the one question | `guidelines.yaml`, OpenSanctions; LLM writes reasons only |
| 7 Issue | decision | quote letter, broker draft, signed record | Ed25519 (`cryptography`) |

### The agentic verifier

![Agentic verifier loop and stop rules](docs/diagrams/agent.png)

For each claim the verifier starts with Crustdata Enrich, fetched once and shared across all claims. After every step the code, not the model, asks whether the observations now settle the claim using the same state rules as step 4. If not, the model picks the next tool from a fixed list. The code rejects unknown tools, bad arguments and repeats, reserves credits before the call, and saves an intent record so a crash mid-search resumes cleanly. The loop stops on one of five reasons, shown in the UI beside every fact:

| `trace_stop` | Meaning |
| --- | --- |
| `settled` | The evidence settled the claim. |
| `max_steps` | Six steps without a settling source. The claim stays unverifiable. |
| `budget` | The next call would exceed the claim's credit budget (`ASSAY_AGENT_CREDIT_BUDGET`, default 16). |
| `error` | The model asked for an invalid or repeated call, or a source failed. |
| `no_tools` | The model cannot call tools, so the fixed lookup chain ran instead. |

Every step is stored as `{step, tool, args, summary, credits, url, ok, error, at}` in the `agent_steps` table and returned on the fact as `trace`. Code: [`api/app/pipeline/agent.py`](api/app/pipeline/agent.py), [`api/app/agent_tools.py`](api/app/agent_tools.py).

### Fact states

| State | Meaning |
| --- | --- |
| **Verified** | The best evidence has enough confidence and agrees with the claim within the field's tolerance (for headcount, 20%). |
| **Differs** | The best evidence has enough confidence and disagrees beyond tolerance. |
| **Unverifiable** | Evidence is missing or too weak to classify the claim. Shown as "Could not verify". |
| **Stale** | All usable observations are older than the freshness window, 90 days by default. |
| **Conflicting** | Two strong observations disagree with each other beyond tolerance. |

The verification score `S_m` is the share of claims verified, weighted by how much each claim matters for underwriting. See [docs/MATH.md](docs/MATH.md).

### Decisions

![Decision flow](docs/diagrams/decision.png)

| Decision | Rule |
| --- | --- |
| **Decline** | An exclusion applies, or the company cannot be resolved and `S_m` is below 0.5. |
| **Refer** | With no decline rule: the company is unresolved, `S_m` is below 0.8, a material fact differs or conflicts, the submission contradicts itself, headcount is missing, the policy covers more than 1,000 lives, or a sanctions screen hits. |
| **Quote** | No decline or referral rule fires. |

For a referral, Assay ranks the open questions by their estimated effect on the premium and drafts the one that matters most. Rules live in [`api/guidelines.yaml`](api/guidelines.yaml).

### Persist, then act

![Crash-safe step loop](docs/diagrams/pipeline.png)

The idempotency key is the SHA-256 of the normalised submission bytes plus the email `Message-ID`. A worker restart scans for unfinished submissions and resumes each at its first step not marked done. Cached lookups are reused, so a resume spends no extra credits, and nothing is issued twice.

## Live Crustdata results

The sample broker submissions are test files we wrote. The Pune samples describe Dexters Logistics Pvt. Ltd. (`dexters.co.in`, Crustdata ID `1135896`), a real company found through Crustdata. Crustdata reported 141 employees with the headquarters in Pune. The claimed 120 employees fall within the 20% tolerance.

| Sample | Decision | What happened |
| --- | --- | --- |
| [pune-clean](samples/pune-clean/) | Refer | 7 of 9 claims verified, weighted score 0.73. Mumbai and Nagpur offices could not be verified after up to 6 agent steps each. Illustrative premium Rs 10,82,300. |
| [pune-messy](samples/pune-messy/) | Refer | OCR read the scanned form and the trading name resolved to Dexters. Sanctions note `N-SANC-01` recorded. |
| [contradictory](samples/contradictory/) | Refer | The documents disagreed on headcount and offices. The broker question asks which headcount to cover. |
| [injected](samples/injected/) | Refer | Hidden instructions in the PDF raised security note `N-SEC-01`. Decision and premium matched the clean submission. |
| [unknown](samples/unknown/) | Decline | The fictional applicant could not be resolved; rule `D-UNRES-01` fired. |

A full live run on Azure with the agentic verifier used **3.4 Crustdata credits**. The five samples together used about 12. Credits are read from the `x-credits-used` response header on every call. See [NOTES.md](NOTES.md).

## Connect an AI agent over MCP

![MCP flow](docs/diagrams/mcp.png)

Assay serves the Model Context Protocol over Streamable HTTP at `/mcp`, beside the REST API.

```bash
claude mcp add --transport http assay https://assay-api.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io/mcp
```

```bash
claude mcp add --transport http assay http://localhost:8000/mcp
```

| Tool | What it does |
| --- | --- |
| `verify_company_claims` | Runs the full submission pipeline. Only `company_name` is required; pass a domain, headcount and up to 50 cities. Returns facts with states, sources and fetch times. |
| `get_quote` | Reads the decision and quote id for a `submission_id`. An issued quote carries the illustrative INR premium; a referral or decline returns a null premium. |
| `audit_export` | Returns the signed record, public key, hash chain and verification results. |

Try this prompt:

> Use Assay to check the broker's claim that Dexters Logistics (`dexters.co.in`) has 120 staff in Pune and Mumbai. Show the fact states and sources with their fetch times. Then get the decision, illustrative INR premium and quote id, and check whether the signed audit record and hash chain verify.

The server uses its default model unless the client sends `X-Assay-LLM-Model` and `X-Assay-LLM-Key` headers:

```bash
claude mcp add-json assay '{"type":"http","url":"https://<api>/mcp","headers":{"X-Assay-LLM-Model":"openai/gpt-4o-mini","X-Assay-LLM-Key":"${ASSAY_MCP_LLM_KEY}"}}'
```

A self-hosted server must list its hostnames in `ASSAY_MCP_ALLOWED_HOSTS`; loopback is allowed by default. The verification tool waits up to 45 seconds; if the run is still going, call it again with the same inputs to collect the result from the same submission.

## Compliance and audit

- **Signed decisions.** Assay signs the SHA-256 digest of the canonical record with Ed25519. The record holds the rule ids that fired, the facts and source snapshot hashes, and the guidelines and rate table versions.
- **Audit export.** The ledger chains entries by hash for each submission. `GET /audit/{submission_id}/export` returns the chain, signed record, public key and verification results. The web app's Verify record page checks any record.
- **PII redaction.** Presidio redacts names, contact details and identifiers before text reaches the LLM, keeping the office locations and business names verification needs. Census rows are aggregated and raw upload bytes cleared after intake.
- **Prohibited rating factors.** Pricing rejects factors the guidelines forbid, including caste, religion, gender and health conditions.
- **Model provenance.** The signed record lists every LLM call's purpose, provider, model, prompt version and response mode.
- **Untrusted input.** Text in documents, web pages and API responses never changes guidelines, rates, limits or the pipeline. See [docs/SECURITY.md](docs/SECURITY.md).
- **Your key stays yours.** A browser-supplied LLM key lives in `sessionStorage`, travels per request in a header, and is never written to the database, logs, ledger, SSE events or error messages.

## Robustness: the chaos suite

The chaos suite injects failures with fixtures and a stand-in LLM, so it spends zero Crustdata credits. It runs in CI on every pull request, from the web app's Failure tests page, or with `POST /api/chaos/run`. Code: [`api/app/chaos.py`](api/app/chaos.py), [`api/tests/chaos/`](api/tests/chaos/).

| Case | Expected behaviour |
| --- | --- |
| `crustdata_timeout` | Retry with jittered backoff, use cached evidence and mark old facts stale. |
| `crustdata_429` | Honour `x-ratelimit-reset`, then retry. |
| `crustdata_nonsense` | Reject the malformed response and record the reason. |
| `crustdata_402` | Report exhausted credits and move to the fallbacks without retrying. |
| `missing_fields` | Resolve by name and refer with a question about headcount. |
| `contradictory` | Flag conflicting documents and refer with a question. |
| `injected_pdf` | Record a security note and keep the same price and decision. |
| `unknown_company` | Keep the applicant unresolved and the facts unverifiable. |
| `crash_resume` | Resume at verification, reuse cached lookups and issue once. |
| `duplicate_submit` | Return the existing submission id; one quote, one record. |
| `bad_llm_key` | Show a redacted error, skip retry, resume after the key is replaced. |

## Deployment

![Deployment on Azure](docs/diagrams/deployment.png)

<sub>Source: [`docs/diagrams/deployment.drawio`](docs/diagrams/deployment.drawio), exported with the draw.io CLI.</sub>

Every pull request runs ruff, pytest, the chaos suite, web lint, typecheck and build, and gitleaks. A merge to `main` signs in to Azure with GitHub OIDC (no stored secrets), builds both images in Azure Container Registry, rolls the two Container Apps and smoke-tests `/health`. See [docs/CICD.md](docs/CICD.md) and [docs/INFRA.md](docs/INFRA.md).

## Quick start

Set the Crustdata key from the repo root. The optional second command sets Groq as the server's default model.

```bash
./scripts/set-keys.sh
```

```bash
./scripts/set-keys.sh groq
```

Start the backend with Python 3.11 or newer. The API and its interactive docs are at `http://localhost:8000` and `/docs`.

```bash
cd api
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt -r requirements-heavy.txt
python -m spacy download en_core_web_sm
fastapi dev app/main.py
```

In another terminal, start the frontend and open `http://localhost:3000`.

```bash
cd web && npm install && npm run dev
```

Run a sample from the command line. It prints the facts, decision, question and credits used.

```bash
api/.venv/bin/python scripts/run_sample.py samples/pune-clean
```

Run the tests and the chaos suite.

```bash
cd api && pytest -q && pytest -q tests/chaos
```

<details>
<summary><b>Environment variables</b></summary>

Set backend variables in the shell or the git-ignored root `.env`, and frontend variables in `web/.env.local`. See [`.env.example`](.env.example).

| Variable | Purpose |
| --- | --- |
| `CRUSTDATA_API_KEY` | Server key for Crustdata company data and web search. |
| `LLM_MODEL` | Optional server model in LiteLLM format. The live deployment uses `groq/openai/gpt-oss-20b`. |
| `LLM_API_KEY` | Optional server key for `LLM_MODEL`. |
| `LLM_FALLBACK_MODEL` | Optional comma list of server models tried when the default hits a rate limit. |
| `SEARXNG_URL` | Optional base URL for the SearXNG search fallback. |
| `ASSAY_AGENT_MAX_STEPS` | Agent steps per claim. Defaults to 6. |
| `ASSAY_AGENT_CREDIT_BUDGET` | Crustdata credit budget per claim. Defaults to 16. |
| `ASSAY_MCP_ALLOWED_HOSTS` | Comma list of hostnames the MCP server accepts. |
| `ASSAY_DB_PATH` | SQLite file. Defaults to `api/assay.db`. |
| `ASSAY_SIGNING_KEY_PATH` | Ed25519 private key file, generated on first use. Defaults to `~/.assay/ed25519.key`. |
| `ASSAY_FRESHNESS_DAYS` | Fact freshness window. Defaults to 90. |
| `ASSAY_FAULTS` | Comma list of faults to inject locally. |
| `ASSAY_OFFLINE` | Set to `1` to disable live lookups. |
| `ASSAY_CORS_ORIGINS` | Comma list of browser origins. Defaults to `http://localhost:3000`. |
| `NEXT_PUBLIC_API_URL` | API base URL for the web app. Defaults to `http://localhost:8000`. |

</details>

<details>
<summary><b>Bring your own LLM key</b></summary>

In the web app's Settings, enter any LiteLLM `provider/model` and a key for that provider. The key stays in the browser's `sessionStorage` and is sent on each API call in the `X-Assay-LLM-Key` header. The API holds it in memory for that run and passes it to LiteLLM as `api_key`. After a server restart, resume from the browser to supply it again, or let the server default take over.

</details>

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | Next.js (App Router), TypeScript, Tailwind CSS v4, shadcn/ui, Magic UI, React Bits, motion, Familjen Grotesk |
| API | FastAPI, Pydantic, Server-Sent Events, idempotency middleware, FastMCP at `/mcp` |
| Pipeline | Python 3.11+, plain step functions, httpx with tenacity retries |
| Ledger | SQLite in WAL mode with a per-submission hash chain |
| Documents | docling; RapidOCR with PP-OCRv6 small on onnxruntime (CPU); Tesseract fallback; Microsoft Presidio for PII |
| Evidence | Crustdata (Identify, Enrich, Job Search, Web Search, Web Fetch); SearXNG; crawl4ai; GLEIF; OpenSanctions |
| Matching | RapidFuzz |
| LLM | LiteLLM, any provider; Groq `openai/gpt-oss-20b` on the live server |
| Signing | Ed25519 and SHA-256 via `cryptography` |
| Infra | Azure Container Apps and Container Registry, GitHub Actions with OIDC |

## Repository layout

```text
assay/
├── api/                      FastAPI service
│   ├── app/main.py           routes, SSE, idempotency
│   ├── app/mcp_server.py     MCP tools at /mcp
│   ├── app/pipeline/         intake, resolve, verify, agent, compare, price, decide, issue
│   ├── app/adapters/         crustdata, websearch, searxng, crawl, gleif, llm
│   ├── app/math/             confidence, states, pricing, claimscore, match
│   ├── app/ledger.py         SQLite state machine and hash chain
│   ├── guidelines.yaml       underwriting rules
│   ├── rates.yaml            ILLUSTRATIVE rate table
│   └── tests/                pytest, including tests/chaos/
├── web/                      Next.js app: landing, workspace, /agents
├── samples/                  broker submissions we wrote for testing
├── docs/                     design and planning docs, diagrams, assets
├── scripts/                  key setup and sample runner
└── .github/workflows/        ci.yml, deploy.yml
```

## Documentation

| Doc | What is in it |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Layers, diagrams, where state lives and why |
| [MATH.md](docs/MATH.md) | Confidence, state rules, weighted score, pricing and question choice |
| [SECURITY.md](docs/SECURITY.md) | Untrusted input, prompt injection, PII and key handling |
| [API.md](docs/API.md) | REST endpoints and SSE events |
| [DATA_MODEL.md](docs/DATA_MODEL.md) | Ledger tables |
| [INTEGRATIONS.md](docs/INTEGRATIONS.md) | Crustdata and fallback sources |
| [DEMO.md](docs/DEMO.md) | Walkthrough, search trace and live MCP session |
| [DESIGN.md](docs/DESIGN.md) | Visual direction and tokens |
| [TESTING.md](docs/TESTING.md) | Unit and chaos tests |
| [CICD.md](docs/CICD.md) · [INFRA.md](docs/INFRA.md) | Pipeline and Azure setup |

## Credits and license

All code was written during ContextCon Build on 19 December 2026; only the planning documents in `docs/` predate 11:00 AM. Open source libraries and data are credited in [REUSED.md](REUSED.md), and every approach we tried is logged in [NOTES.md](NOTES.md). Company data from [Crustdata](https://crustdata.com).

Assay is released under the [MIT License](LICENSE). Rates and premiums are illustrative and are not an offer of insurance.
