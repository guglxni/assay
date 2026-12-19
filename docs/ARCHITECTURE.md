<img src="assets/logo.svg" width="58" alt="Assay">

# Assay architecture

[README](../README.md) · [Request lifecycle](#request-lifecycle) · [Verification](#verification) · [Recovery](#recovery-and-idempotency) · [Deployment](#deployment) · [Figure sources](#figure-sources)

A submission has a stable identity. Each revision has its own decision. The distinction lets an underwriter retry an upload without duplicating work, then record a broker correction without losing the original decision.

![Assay architecture from browser and MCP entry points through the shared worker to evidence providers, policy rules and signed output](diagrams/system.png)

[Full-size diagram](diagrams/system.png) · [Mermaid source](diagrams/system.mmd)

## Components and ownership

| Component | Responsibility | Implementation |
| --- | --- | --- |
| Web workspace | Collect files or text, render progress and inspect evidence, revisions and signed records | [Next.js routes](../web/app), [data hooks](../web/lib/data.ts), [stream reader](../web/lib/events.ts) |
| HTTP API | Validate input, deduplicate submissions, accept answers, serve events and export audits | [FastAPI routes](../api/app/main.py) |
| MCP server | Convert company claims into a submission and expose the same quote and audit data to agents | [Streamable HTTP tools](../api/app/mcp_server.py) |
| Worker | Serialize work per submission, resume unfinished steps and commit completed outputs | [Orchestrator](../api/app/orchestrator.py) |
| Ledger | Store revisions, observations, evidence traces, events, quotes and records in SQLite with WAL | [Schema and transactions](../api/app/ledger.py), [submission view](../api/app/view.py) |
| Evidence adapters | Collect source observations and report failures and credit use | [Crustdata](../api/app/adapters/crustdata.py), [read-only tools](../api/app/agent_tools.py), [fixed fallbacks](../api/app/pipeline/fallback.py) |
| Policy engine | Compute fact states, scores, exposure, illustrative premiums and rule outcomes | [Math](../api/app/math), [guidelines](../api/guidelines.yaml), [illustrative rates](../api/rates.yaml) |

## Request lifecycle

![Sequence showing duplicate and new submissions, optional external calls, ledger commits and browser events](diagrams/lifecycle.png)

1. **Accept.** `POST /api/submissions` accepts multipart `files` and optional `text`. Supported extensions are `.eml`, `.pdf`, `.xlsx`, `.csv` and `.txt`. A file over 10 MiB returns 413, an unsupported type returns 415 and an empty request returns 422.
2. **Identify.** An explicit `Idempotency-Key` takes priority. Otherwise the API sorts normalized file digests and email Message-IDs, then hashes the canonical representation. File order does not change the key. A client supplying its own key must choose a new one for a different payload.
3. **Schedule.** A new submission and its initial steps are stored before the ID enters the worker queue. The response is 202. A known key returns 200 and the existing submission status, including for a failed run.
4. **Observe.** `GET /api/submissions/{sid}/events` reads persisted event rows using a dedicated connection. Reconnect with the numeric `Last-Event-ID` header to continue after that event. The queue schedules work. SQLite supplies the event history.
5. **Read.** `GET /api/submissions/{sid}` assembles the current view. Progress events can appear while a step is running. Read the committed view for its final results.

### Agent access

![MCP sequence from tool discovery to a referral and an audit export](diagrams/mcp.png)

The MCP server mounts at `/mcp`. `verify_company_claims` needs a company name and accepts a domain, headcount, offices and industry. It formats the input as pasted text, calls the same submission service as REST and waits up to 45 seconds. Repeating identical inputs can retrieve the result of a longer run. An office count alone cannot identify individual cities.

`get_quote` reads the current revision. Its `premium_inr_illustrative` field is null for referrals and declines, even when an internal worksheet exists. `audit_export` returns the record and chain for inspection. See [client configuration](../README.md#connect-an-mcp-client).

## Seven persisted steps

| Step | Inputs and work | Saved result |
| --- | --- | --- |
| 1. [Intake](../api/app/pipeline/intake.py) | Parse documents and rows. Redact personal details, extract claims and check quoted text against the input. | Claims, provenance, missing fields, security notes and internal contradictions |
| 2. [Resolve](../api/app/pipeline/resolve.py) | Look up domain and company name. Compare candidates with the claimed identity. | A company ID or unresolved result, match method and lookup history |
| 3. [Verify](../api/app/pipeline/verify.py) | Collect observations for each checkable field. Share enrichment across claims. | Source, endpoint, field path, value, fetch time, confidence and snapshot hash when available |
| 4. [Compare](../api/app/pipeline/compare.py) | Compare observations against the claim and each other. | A fact state, rule number, best observation and verification scores |
| 5. [Price](../api/app/pipeline/price.py) | Choose exposure and apply the illustrative rate table and loadings. | A worksheet with factor rows, or a reason pricing is unavailable |
| 6. [Decide](../api/app/pipeline/decide.py) | Evaluate guidelines, contradictions and sanctions results. | Outcome, triggered rule IDs, supporting facts and a broker question when useful |
| 7. [Issue](../api/app/pipeline/issue.py) | Write the letter, validate references, assemble the record and sign its digest. | Revision-specific quote ID, letter, draft and signed record |

### From a document to one company

[Document parsing](../api/app/adapters/documents.py) uses Docling and CPU OCR for scans. RapidOCR uses ONNX Runtime with a Tesseract fallback. [PII handling](../api/app/pii.py) uses Presidio and spaCy. Intake aggregates census rows and clears the raw upload bytes on successful completion. Until then, the ledger can contain the original files. Use synthetic inputs.

Resolution tries domain and name lookups, relaxing an exact name search when it yields no candidates. A domain match with confidence at least 0.90 and the same registrable domain can win directly. Otherwise the [matching function](../api/app/math/match.py) weighs name similarity, domain and location at 50%, 30% and 20%. Without a domain it rescales the other two weights. With a top score of at least 0.60 and a gap under 0.15 between two candidates, the resolver can ask the model to choose between their IDs. An unresolved result remains visible to the decision rules.

## Verification

A claim is what the applicant submitted. An observation is what a source returned. A fact binds the claim to its evaluated state. This separation explains how two submitted headcounts can disagree even if there is only one external observation.

### Choosing the next lookup

The [planner](../api/app/pipeline/agent.py) checks model tool support through LiteLLM. In live mode with a capable model, it can choose one read-only tool per turn. If tool selection is unavailable the verifier uses a fixed path. That path tries enrichment and fills gaps with Crustdata Web Search, SearXNG, the company site and GLEIF, subject to configuration. Offline mode suppresses live lookups. Model-dependent extraction can still require credentials.

<details open>
<summary>Per-claim verification loop</summary>

<img src="diagrams/agent.png" width="645" alt="Check for settled evidence, choose and validate a tool, reserve credits, persist intent and checkpoint the result before continuing">

</details>

- **Stop early.** The same state function used by Compare tests the accumulated observations. Verified, differs and conflicting settle a claim. The default limit is six tool steps per claim.
- **Bound cost.** The default allowance is 16 credits per claim. A paid call must fit with its retry reserve before dispatch. The reserve limits local spending decisions. The provider’s `x-credits-used` header supplies the reported cost.
- **Constrain tools.** Code validates the tool and arguments and rejects repeats. Company-site fetches use restricted paths on the resolved domain. Direct crawling pins a public address and disallows redirects. Web support judgments must include a verbatim quote containing the proposed value.
- **Record the trail.** Inspect `trace` and `trace_stop` on each fact in the submission view. Possible stops include `settled`, `max_steps`, `budget`, `error` and `no_tools`. A stop reason describes the search. Compare still evaluates the evidence collected so far.
- **Handle provider errors.** Crustdata timeouts and 429s use bounded retries with jitter and reset hints. Authentication, payment and access errors end that attempt without retry. Cache entries retain their original fetch times, so old evidence can become stale.

### Model boundary

The browser stores a user-selected model and key in session storage and passes `X-Assay-LLM-Model` and `X-Assay-LLM-Key` to the API. [Run configuration](../api/app/llmconfig.py) keeps the key in memory. A process restart loses that binding. The browser can supply it again on resume, or the run can use a configured server default.

The [LiteLLM adapter](../api/app/adapters/llm.py) requests structured output where supported and validates the response against a schema. A rejected strict schema can fall back to JSON mode. A rate-limited server model can use `LLM_FALLBACK_MODEL` with the same server key. This fallback does not silently replace a user-selected model. Logs of model calls retain purpose, provider, model, prompt version, mode and success status.

Documents and web pages can supply evidence. They cannot update rates, guidelines or tool limits. The model helps extract claims, break close identity ties, choose lookups, assess textual support and draft reasons. The following calculations run in Python.

## From evidence to a decision

[Confidence](../api/app/math/confidence.py) is the source weight multiplied by `2^(-age_days / half_life_days)`. The configured half-life is 180 days. The separate freshness window defaults to 90 days. [State assignment](../api/app/math/states.py) evaluates these checks in order.

| Test | State |
| --- | --- |
| No observation reaches the 0.50 usable threshold | Unverifiable |
| All usable observations are outside the freshness window | Stale |
| Two observations at or above 0.70 disagree beyond tolerance | Conflicting |
| The best observation reaches 0.70 and agrees within tolerance | Verified |
| The best observation reaches 0.70 and disagrees beyond tolerance | Differs |
| Remaining evidence falls short of 0.70 | Unverifiable |

A fresh web observation weighted 0.60 can therefore appear in the evidence panel without verifying the claim. The [weighted score](../api/app/math/claimscore.py) divides the sum of materiality weights for verified facts by the total weight of all facts. An empty denominator yields zero.

### Worked example

In the [contradictory sample](../samples/contradictory), the email claims 120 employees and the PDF claims 210. Pricing selects the larger submitted headcount. If a headcount differs from a strong observation, the exposure is the greater of the claim and the observed count reduced by the allowed tolerance, rounded up. With 141 observed and a 20% tolerance this gives `max(210, ceil(141 × 0.8)) = 210`.

The [illustrative pricing calculation](../api/app/math/pricing.py) multiplies lives by the base rate, industry, location and size factors, then applies the uncertainty and expense loadings before rounding. A missing headcount produces no worksheet. The exposure calculation never resolves an internal contradiction.

<img src="diagrams/decision.png" width="550" alt="An exclusion or unresolved company below the score floor leads to decline. Referral rules come next. Otherwise the result is quote.">

Decline takes precedence over referral. An excluded industry or an unresolved applicant below 0.50 triggers decline. Referral conditions include unresolved identity, a weighted score below 0.80, material disagreement, missing headcount, more than 1,000 lives or a possible sanctions match. A screening note alone does not establish a match.

Here, `R-CONTRA-01` requires review. The contradictory headcounts take priority for the broker question. The estimated effect uses the difference in lives times the unrounded per-life premium. Other eligible questions are ranked by their estimated premium effect. A broker answer remains subject to verification.

## Recovery and idempotency

<img src="diagrams/pipeline.png" width="700" alt="Duplicate submissions reuse their ID. Crashes resume unfinished work. Failed steps wait for explicit resume.">

The worker runs one async queue and uses an in-process lock per submission. A step reads completed inputs and queues writes through `StepContext.write`. The runner commits those writes, the output, completion status, chain entry and completion event together. Live progress events and tool checkpoints have their own persistence boundaries.

| Interruption or action | What happens next |
| --- | --- |
| Process stops before a step commits | Startup enqueues pending or running submissions without an errored step. Completed steps keep their outputs. |
| Process stops during a paid agent lookup | The saved intent marks an uncertain call. Recovery charges the reserve to the local allowance and records the interruption instead of automatically repeating the call. |
| A step fails | A redacted error and `step_error` event explain the failure. `POST /api/submissions/{sid}/resume` resets failed or running steps and rebinds model configuration. |
| The broker supplies new information | `POST /api/submissions/{sid}/answer` stores provenance, increments the revision and reruns Verify through Issue. Intake and Resolve remain complete. |
| A watcher test arrives | `POST /api/submissions/{sid}/watch/test` previews a change against a priced quote. It does not bind a new policy. |

### Revisions and audit

The ledger enforces uniqueness on `(submission_id, revision)` for quotes and records. The original quote ID derives from the idempotency key. Subsequent revisions append their revision number and link the earlier quote to its successor. The latest submission view can change while earlier records retain the evidence used at issue time.

[Signing](../api/app/signing.py) uses Ed25519 over the SHA-256 digest of canonical record JSON. The record captures claim provenance, snapshot hashes, the worksheet, rule IDs, reasons, model metadata, guideline and rate versions, and the chain head available at signing.

| Route | Use |
| --- | --- |
| `GET /api/records/{record_id}` | Read the canonical JSON, digest, signature and public key. |
| `POST /api/records/verify` | Check a supplied record and signature. |
| `GET /api/audit/{sid}/export` | Download the chain, latest signed record and separate verification results. The shorter `/audit/{sid}/export` route is also available. |

A valid signature checks the record against a key. Verifying the issuer also requires a trusted copy of the public key. A source snapshot hash identifies the evidence used at the time and cannot establish whether a company claim is true today.

## Deployment

![GitHub Actions builds images for Azure Container Registry. Browser and MCP clients reach the API in Central India. Ledger and signing key are separate resources.](diagrams/deployment.png)

[Editable draw.io source](diagrams/deployment.drawio) · [Vector export](diagrams/deployment.svg) · [CI](../.github/workflows/ci.yml) · [Azure workflow](../.github/workflows/deploy.yml)

The web app serves the Next.js client. The browser contacts FastAPI directly using `NEXT_PUBLIC_API_URL`. Configure `ASSAY_CORS_ORIGINS` for the web origin and `ASSAY_MCP_ALLOWED_HOSTS` for MCP host validation. Restrict access at the gateway. The diagram groups logical dependencies and does not specify a storage mount.

The single-worker design assumes a shared view of the ledger within one API process. Recovery across container replacement requires persistent storage for SQLite and its WAL files, and continued access to the original signing key. Separate replicas with independent local disks would have different histories and idempotency indexes. A process-local lock cannot coordinate them.

## Figure sources

The repository keeps editable sources beside the PNGs used on GitHub and SVGs for zooming. Run these examples from the repository root with Mermaid CLI and draw.io installed. Substitute the path to your draw.io executable on other platforms.

```bash
mmdc -i docs/diagrams/system.mmd -o /tmp/assay-system.png -s 2 -w 1400
/Applications/draw.io.app/Contents/MacOS/draw.io --export --format png --scale 2 --border 18 -o /tmp/assay-deployment.png docs/diagrams/deployment.drawio
```

[System](diagrams/system.mmd) · [Lifecycle](diagrams/lifecycle.mmd) · [Verifier](diagrams/agent.mmd) · [Decision](diagrams/decision.mmd) · [Recovery](diagrams/pipeline.mmd) · [MCP](diagrams/mcp.mmd) · [Deployment](diagrams/deployment.drawio)

For further detail see the [data model](DATA_MODEL.md), [math](MATH.md), [security notes](SECURITY.md) and [test strategy](TESTING.md). The linked implementation files describe the current runtime where earlier design notes differ.
