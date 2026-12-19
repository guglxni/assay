# Assay

**ContextCon Build · Underwriting + Messy data · Bengaluru, 19 December 2026**

Assay underwrites group health cover for small and mid-size companies. It takes a broker email, PDF proposal, spreadsheet or pasted text. It extracts claims with their sources, resolves the applicant to a company and checks the claims against Crustdata and public fallbacks. It returns a claim-by-claim evidence board, an illustrative premium worksheet when it can price the submission, and a quote, referral or decline letter with a signed decision record. For a referral, it drafts one question for the broker when an answer can change the result.

**Every submission is synthetic. Every rate is ILLUSTRATIVE.**

Live demo: https://assay-web.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io (API: https://assay-api.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io/docs). Hosted on Azure Container Apps, Central India.

Demo video: TBD

## Architecture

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

The evidence board shows the claimed and observed values, the source and fetch time, and the rule that assigned each state. The pipeline computes states, prices and decisions in code. See the [architecture notes](docs/ARCHITECTURE.md).

## Fact states and decisions

| Fact state | Meaning |
| --- | --- |
| Verified | The best evidence has enough confidence and agrees with the claim within the field's tolerance. |
| Differs | The best evidence has enough confidence and disagrees with the claim beyond tolerance. |
| Unverifiable | Available evidence is missing or too weak to classify the claim. |
| Stale | All usable observations are older than the freshness window, 90 days by default. |
| Conflicting | Two strong observations disagree with each other beyond tolerance. |

The verification score is the share of claims verified, weighted by how much each claim matters for underwriting.

| Decision | Rule |
| --- | --- |
| Decline | An exclusion applies, or Assay cannot resolve the company and the weighted verification score is below 50%. |
| Refer | With no decline rule, refer if the company is unresolved, the weighted score is below 80%, a material fact differs or conflicts, the submission contradicts itself on a material fact, headcount is missing, or the policy would cover more than 1,000 lives. |
| Quote | No decline or referral rule fires. |

For a referral, Assay uses the estimated effect on the premium to pick a question when the evidence allows it. See the [state, pricing and decision math](docs/MATH.md) and the [implemented guidelines](api/guidelines.yaml).

## Live Crustdata results

The five synthetic samples were run against the real Crustdata API with Groq and fallbacks. The Pune samples use Dexters Logistics Pvt. Ltd. (`dexters.co.in`, Crustdata ID `1135896`). Crustdata reported 141 employees and listed Pune as the headquarters. The clean submission's claimed 120 employees were within the 20% tolerance. Its Mumbai and Nagpur offices remained unverifiable. See the [sample data](samples/company.json) and the [build log](NOTES.md).

| Sample | Decision | What happened |
| --- | --- | --- |
| [pune-clean](samples/pune-clean/) | Refer | Weighted verification score 0.71. Asked the broker to confirm the Nagpur office. |
| [pune-messy](samples/pune-messy/) | Refer | Score 0.73. OCR read the scanned form and the trading name resolved to Dexters. |
| [contradictory](samples/contradictory/) | Refer | The documents disagreed on headcount and offices. The broker question asks which headcount to cover. |
| [injected](samples/injected/) | Refer | The hidden instructions triggered security note `N-SEC-01`. The decision and illustrative premium matched the clean submission. |
| [unknown](samples/unknown/) | Decline | The fictional applicant could not be resolved. Claims remained unverifiable and rule `D-UNRES-01` fired. |

The five runs used **about 12 Crustdata credits** in total. A separately logged fully live clean run used **3.4 credits**. Assay records usage from the `x-credits-used` response header. See [NOTES.md](NOTES.md).

## Compliance and audit

- **Signed decisions.** Assay signs the SHA-256 digest of the canonical record with Ed25519. The record includes the rule IDs that fired, the underlying facts and source snapshot hashes, and the guidelines and rate table versions.
- **Audit export.** The SQLite ledger links entries by hash for each submission. `GET /audit/{submission_id}/export` returns the chain, signed record, public key and verification results.
- **PII redaction.** Presidio redacts personal names, contact details and identifiers before text reaches the LLM. It preserves office locations and business names needed for verification. Intake aggregates census rows and clears raw upload bytes after processing.
- **Rating factors.** Pricing rejects prohibited factors defined in the guidelines, including caste, religion, gender and health conditions.
- **Model provenance.** The signed record includes each LLM call's purpose, provider, model, prompt version and response mode. Document text is treated as untrusted input.

See the [security and data handling notes](docs/SECURITY.md).

## Robustness

The ledger saves each completed step. A worker restart resumes from the first unfinished step. Resubmitting the same files returns the same submission and quote IDs. The chaos suite uses fixtures and a stand-in LLM, so it spends zero Crustdata credits. Run it from the web app's failure tests page or with `POST /api/chaos/run`. See the [chaos runner](api/app/chaos.py).

| Case | Expected behaviour |
| --- | --- |
| `crustdata_timeout` | Retry, use cached evidence and mark old facts stale. |
| `crustdata_429` | Wait for the rate-limit reset, then retry. |
| `crustdata_nonsense` | Reject the malformed response and record the reason. |
| `crustdata_402` | Report exhausted credits and try fallbacks without retrying the failed call. |
| `missing_fields` | Resolve by name and refer with a question about headcount. |
| `contradictory` | Flag conflicting documents and refer with a question. |
| `injected_pdf` | Record a security note and keep the same price and decision. |
| `unknown_company` | Keep the applicant unresolved and the facts unverifiable. |
| `crash_resume` | Resume at verification, reuse cached lookups and issue once. |
| `duplicate_submit` | Return the existing submission ID and keep one quote and one record. |
| `bad_llm_key` | Show a redacted error, skip retry and resume after the key is replaced. |

## Quick start

From the repo root, set the Crustdata key. Skip the two server LLM prompts if you plan to use the Groq preset or bring your own key in the browser. The optional second command sets Groq as the server default.

```bash
./scripts/set-keys.sh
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

In another terminal, start the frontend from the root of a checkout that contains `web/`. Open `http://localhost:3000`.

```bash
cd web
npm install
npm run dev
```

To run a sample directly, set the server model and key, then run from the repo root. The script prints the facts, decision, question and credits used. It uses `samples-run.db` by default.

```bash
api/.venv/bin/python scripts/run_sample.py samples/pune-clean
```

### Environment variables

Set backend variables in the shell or in the git-ignored root `.env`. Set frontend variables in the shell or `web/.env.local`. See [`.env.example`](.env.example).

| Variable | Purpose |
| --- | --- |
| `CRUSTDATA_API_KEY` | Server key for live company data and Crustdata Web Search. |
| `LLM_MODEL` | Optional server model in LiteLLM format. The demo preset is `groq/openai/gpt-oss-120b`. |
| `LLM_API_KEY` | Optional server key for `LLM_MODEL`. |
| `SEARXNG_URL` | Optional base URL for the SearXNG search fallback. |
| `ASSAY_DB_PATH` | SQLite file. Defaults to `api/assay.db` for the API. |
| `ASSAY_SIGNING_KEY_PATH` | Ed25519 private key file. Defaults to `~/.assay/ed25519.key` and is generated on first use. |
| `ASSAY_FRESHNESS_DAYS` | Fact freshness window. Defaults to 90. |
| `ASSAY_FAULTS` | Comma-separated fault names for local failure injection. |
| `ASSAY_OFFLINE` | Set to `1` to disable live data lookups. |
| `ASSAY_CORS_ORIGINS` | Comma-separated browser origins. Defaults to `http://localhost:3000`. |
| `NEXT_PUBLIC_API_URL` | Public API base URL for the web app. Defaults to `http://localhost:8000`. |

### Bring your own LLM key

In web Settings, enter any LiteLLM `provider/model` and a key for that provider. The key stays in browser `sessionStorage` between requests. The browser sends it in the `X-Assay-LLM-Key` header when calling the API. The API holds it in memory for that run and passes it to LiteLLM. After a restart, resume from the browser to supply the key again or use the configured server default.

## Connect an MCP client

Assay exposes Streamable HTTP on `/mcp` on the same server as the REST API. Replace `<api>` with the deployed hostname. Set `ASSAY_MCP_ALLOWED_HOSTS` on the server to the hostnames it should accept, as a comma-separated list. Use a trusted deployment with HTTPS and restrict access at the gateway. A local API accepts loopback hosts by default.

```bash
claude mcp add --transport http assay 'https://<api>/mcp'
# Or connect to the local development API
claude mcp add --transport http assay http://localhost:8000/mcp
```

Use the server's default model, or configure the MCP client to send `X-Assay-LLM-Model` and `X-Assay-LLM-Key` as HTTP headers. In Claude Code you can reference a secret environment variable from your MCP config. For example, start Claude Code with `ASSAY_MCP_LLM_KEY` in its environment and use this registration in place of the preceding command.

```bash
claude mcp add-json assay '{"type":"http","url":"https://<api>/mcp","headers":{"X-Assay-LLM-Model":"openai/gpt-4o-mini","X-Assay-LLM-Key":"${ASSAY_MCP_LLM_KEY}"}}'
```

> Use Assay to check the broker's claim that Dexters Logistics (`dexters.co.in`) has 120 staff in Pune and Mumbai. Show the fact states and sources with their fetch times. Then get the decision, illustrative INR premium and quote ID, and check whether the signed audit record and hash chain verify.

- `verify_company_claims` runs the existing submission pipeline. Only `company_name` is required. Pass up to 50 cities for office-by-office verification. A count alone is returned as a submitted claim.
- `get_quote` takes the resulting `submission_id` and reads its current decision and quote ID. An issued quote includes the illustrative premium in INR. A referral or decline returns a null premium.
- `audit_export` takes the same `submission_id` and returns the signed record, public key, hash chain and verification results.

The verification tool waits up to 45 seconds for the worker. If the run is still active, repeat the same inputs to retrieve its results. Identical submissions reuse the existing submission and quote IDs. Failed runs show a reason and can be resumed through the API or web app.

## Models and tools

| Tool | Role |
| --- | --- |
| Crustdata | Identify the company, enrich it with structured evidence and fill gaps with web search. |
| Groq GPT-OSS 120B | Demo server default through LiteLLM, using `groq/openai/gpt-oss-120b`. |
| LiteLLM | Accepts any LiteLLM model for extraction, evidence judgments and written reasons. |
| docling and RapidOCR | Parse documents and read scanned PDFs with PP-OCRv6 small on CPU via ONNX Runtime. |
| Microsoft Presidio | Redacts PII during intake. |

Only the planning documents in `docs/` were written before 11:00 AM. See [REUSED.md](REUSED.md) for library and data credits and [NOTES.md](NOTES.md) for the build log. Assay is [MIT licensed](LICENSE).
