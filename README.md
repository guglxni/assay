<p align="center">
  <img src="docs/assets/wordmark.svg" width="210" alt="Assay">
</p>

<h1 align="center">Underwriting with the evidence attached</h1>

<p align="center">
  <a href="https://github.com/guglxni/assay/actions/workflows/ci.yml"><img alt="CI on main" src="https://github.com/guglxni/assay/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/guglxni/assay/actions/workflows/deploy.yml"><img alt="Azure deployment" src="https://github.com/guglxni/assay/actions/workflows/deploy.yml/badge.svg?branch=main"></a>
  <a href="#quick-start"><img alt="Python 3.11 or newer" src="https://img.shields.io/badge/Python-3.11%2B-0E5A4A"></a>
  <a href="#connect-an-mcp-client"><img alt="MCP over Streamable HTTP" src="https://img.shields.io/badge/MCP-Streamable_HTTP-0E5A4A"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-0E5A4A"></a>
</p>

<p align="center">
  <a href="https://assay-web.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io"><strong>Open the demo</strong></a> ·
  <a href="https://assay-api.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io/docs">API explorer</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="docs/DEMO.md">Demo guide</a> ·
  <a href="#quick-start">Run locally</a>
</p>

[![Assay landing page showing a sample employer, verified claims and an illustrative premium](docs/assets/banner.png)](https://assay-web.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io)

**A broker asks for cover for 120 people. The attached proposal says 210.** Which figure should an underwriter use, and who can explain the choice six months later?

Assay reads a broker submission, identifies the company and checks individual claims against outside evidence. An underwriter can follow a number from its original document to a source observation, an illustrative pricing calculation and the rule behind a quote, referral or decline. Each revision has a signed decision record.

Built for **ContextCon Build · Bengaluru · 19 December 2026** in the Underwriting and Messy Data tracks. The working application covers group health for small and mid-size employers.

> [!IMPORTANT]
> Use synthetic submissions only. All rates and premiums are illustrative. The demo drafts broker messages and does not send them. Live runs can consume Crustdata credits and model tokens.

## Try the contradictory submission

1. Open **New submission** and select the conflicting headcounts sample, or upload the [email](samples/contradictory/email.eml), [proposal](samples/contradictory/proposal.pdf) and [locations sheet](samples/contradictory/locations.csv) together.
2. Open **Evidence** and compare the two headcounts. The email names Pune, Mumbai and Nagpur. The spreadsheet adds Nashik. A disagreement *inside* the submission matters even if an external source supports one version.
3. Open **Pricing**. The illustrative worksheet uses the higher submitted headcount, 210, in this case. Open **Decision** to see why `R-CONTRA-01` still requires human review. A referral can have a worksheet without an issued premium.
4. Open **Broker** to review the question about 120 versus 210. Recording an answer creates a new revision. It becomes a claim to check, so a referral can stand even after the broker replies.
5. Open **Record** to inspect the signature and download the audit chain. Compare the revisions to see which evidence changed the decision.

The screenshots below show a **separate Pune sample run**. Its numbers illustrate how the workspace presents a case. Results depend on the sources available at the time.

![Assay workspace with the seven completed steps, a referral and an illustrative worksheet amount](docs/assets/run.png)

<details>
<summary>Explore the queue, submission form and frontend overview</summary>

![Submission queue with status, score and system health](docs/assets/dashboard.png)

![New submission with upload, pasted text, company and sample options](docs/assets/new.png)

![Landing page overview of the input files, evidence providers and outputs](docs/assets/pipeline.png)

![Workspace capabilities including fact verification, screening, records and MCP](docs/assets/features.png)

</details>

## How Assay works

Two clients share one pipeline. An underwriter can submit files in the browser. An agent can send company claims over [MCP](#connect-an-mcp-client). Both get a submission ID that identifies the evidence, decision and audit history.

![System architecture connecting the web and MCP clients to the worker, SQLite, evidence sources, model and signing key](docs/diagrams/system.png)

| Stage | What the underwriter can inspect |
| --- | --- |
| Intake and resolve | Original claim, document location, contradictions and the matched company or unresolved result |
| Verify and compare | Search attempts, evidence, fetch times, confidence and the rule behind each fact state |
| Price and decide | Illustrative base rate, exposure, adjustments, score and every guideline that fired |
| Issue | Letter, broker draft when applicable, decision record and audit export |

A tool-capable model can select the next lookup for an unsettled claim. Code validates each request and enforces a step and credit budget. Python computes the fact states, illustrative premium and final decision. See the [verification loop](docs/ARCHITECTURE.md#verification), [request lifecycle](docs/ARCHITECTURE.md#request-lifecycle) and [deployment diagram](docs/ARCHITECTURE.md#deployment).

### Where else could this work?

The reusable part is the sequence from claim to evidence to rule to review. A lender could compare reported operating sites with site records. A procurement team could check a certificate against an issuer registry. Each application would need its own data access, matching rules and decision policy. The [current guidelines](api/guidelines.yaml) and [illustrative rates](api/rates.yaml) are specific to group health.

## Reading the evidence board

![Evidence board showing submitted and observed headcount, source timestamps and the selected fact’s search trace](docs/assets/evidence.png)

In the recorded run, Crustdata reported 141 employees. The distance from the claim of 120 is `21 / 141 ≈ 14.9%`, inside the 20% headcount tolerance. The claim of 210 would be `69 / 141 ≈ 48.9%` away. The same observation can support one claim and contradict another.

### Fact states and decisions

| Fact state | Meaning |
| --- | --- |
| Verified | The best evidence has enough confidence and agrees with the claim within the field's tolerance. |
| Differs | The best evidence has enough confidence and disagrees with the claim beyond tolerance. |
| Unverifiable | Available evidence is missing or too weak to classify the claim. |
| Stale | All usable observations are older than the freshness window, 90 days by default. |
| Conflicting | Two strong observations disagree with each other beyond tolerance. |

The verification score is the share of checkable claims verified, weighted by how much each claim matters for underwriting.

| Decision | Rule |
| --- | --- |
| Decline | An exclusion applies, or Assay cannot resolve the company and the weighted verification score is below 50%. |
| Refer | With no decline rule, refer if the company is unresolved, the weighted score is below 80%, a material fact differs or conflicts, documents disagree on a material fact, headcount is missing, exposure exceeds 1,000 lives, or screening flags a possible sanctions match. |
| Quote | No decline or referral rule fires. |

For a referral, Assay uses the estimated effect on the premium to pick a question when the evidence allows it. See the [state, pricing and decision math](docs/MATH.md) and the [implemented guidelines](api/guidelines.yaml).

<details>
<summary>See how Assay chooses between decline, refer and quote</summary>

<img src="docs/diagrams/decision.png" width="550" alt="Decline rules take precedence over referral rules. Otherwise Assay quotes.">

</details>

## Recorded Crustdata results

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
| `agent_tool_timeout` | Preserve the failed tool attempt and finish with available evidence. |
| `agent_budget_exhausted` | Stop before sending a request that exceeds the remaining allowance. |
| `agent_bad_tool` | Reject an unknown tool before dispatch. |

See [recovery and idempotency](docs/ARCHITECTURE.md#recovery-and-idempotency) for the difference between a restart, a retry and a revision.

## Quick start

Use Python 3.11+, Node.js 22 and npm. The commands below assume a Unix shell. For a no-credit check, install the backend dependencies and run the [offline tests](#offline-tests).

From the repo root, set the Crustdata key. Skip the server LLM prompts if you plan to use the Groq preset or bring your own key in the browser. The optional second command sets Groq as the server default.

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

### Submit through REST

With the API running and a server model configured, run this from the repository root. The first request returns HTTP 202. Repeating the same inputs returns HTTP 200 with the existing ID.

```bash
api=http://localhost:8000
curl -sS "$api/api/submissions" \
  -F "files=@samples/contradictory/email.eml" \
  -F "files=@samples/contradictory/proposal.pdf" \
  -F "files=@samples/contradictory/locations.csv"
```

Use the returned `submission_id` as `sid`. Stop the event stream with Ctrl+C before reading the current view and exporting the audit.

```bash
sid=REPLACE_WITH_SUBMISSION_ID
curl -N "$api/api/submissions/$sid/events"
```

```bash
curl -sS "$api/api/submissions/$sid"
curl -sS "$api/api/audit/$sid/export"
```

### Environment variables

Set backend variables in the shell or in the git-ignored root `.env`. Set frontend variables in the shell or `web/.env.local`. See [`.env.example`](.env.example).

| Variable | Purpose |
| --- | --- |
| `CRUSTDATA_API_KEY` | Server key for live company data and Crustdata Web Search. |
| `LLM_MODEL` | Optional server model in LiteLLM format. The setup script’s Groq preset is `groq/openai/gpt-oss-120b`. |
| `LLM_API_KEY` | Optional server key for `LLM_MODEL`. |
| `LLM_FALLBACK_MODEL` | Comma-separated fallback models for a rate-limited server default, using the same key. |
| `ASSAY_AGENT_MAX_STEPS` | Tool steps per claim, six by default. |
| `ASSAY_AGENT_CREDIT_BUDGET` | Local allowance per claim, 16 credits by default. |
| `ASSAY_MCP_ALLOWED_HOSTS` | Hostnames accepted by the MCP endpoint. |
| `ASSAY_SANCTIONS_CACHE_DIR` | Directory for cached screening data. |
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

<details>
<summary>See the agent setup page and an example MCP exchange</summary>

![Agent connection instructions in the Assay frontend](docs/assets/agents.png)

![An MCP client submits claims, retrieves a referral with a null issued premium and exports the signed record](docs/diagrams/mcp.png)

</details>

## Offline tests

From `api/` with the virtual environment active, run the full suite or just the failure scenarios.

```bash
ASSAY_OFFLINE=1 python -m pytest -q
ASSAY_OFFLINE=1 python -m pytest -q tests/chaos
```

The [sample replay tests](api/tests/test_samples_replay.py) use fixtures. Their outcomes can differ from the recorded live runs. See the [CI workflow](.github/workflows/ci.yml) for lint, type checks, build and secret scanning.

## Models and tools

| Tool | Role |
| --- | --- |
| Crustdata | Identify the company, enrich it with structured evidence and fill gaps with web search. |
| Groq GPT-OSS 120B | Optional server preset through LiteLLM, using `groq/openai/gpt-oss-120b`. |
| LiteLLM | Accepts any LiteLLM model for extraction, evidence judgments and written reasons. |
| docling and RapidOCR | Parse documents and read scanned PDFs with PP-OCRv6 small on CPU via ONNX Runtime. |
| Microsoft Presidio | Redacts PII during intake. |

The original planning documents predate the build window. The implementation and these updated guides came later. See [REUSED.md](REUSED.md) for library and data credits and [NOTES.md](NOTES.md) for the build log. Assay is [MIT licensed](LICENSE).
