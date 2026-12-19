# INTEGRATIONS

## Crustdata (primary, optional for scoring)

From the Builder Handbook (Annexure C) and docs.crustdata.com.

- Base URL: `https://api.crustdata.com`
- Headers on every call:
  - `authorization: Bearer $CRUSTDATA_API_KEY`
  - `x-api-version: 2025-11-01`
  - `content-type: application/json`
- Credits: 15,000 with the event promo code. `GET /account/credits` is free. Read `x-credits-used` on every response and log it.
- Rate limits: your key's limits are on the dashboard Endpoints page. On 429 wait and retry; `x-ratelimit-reset` says how long.
- Errors: 401 key not reaching them; 402 out of credits (do not retry); 403 endpoint not allowed for this key (do not retry); 429 retry with backoff.
- MCP server for exploring: `claude mcp add --transport http crustdata https://install.crustdata.com/mcp`

| Endpoint | Use in Assay | Cost (handbook or docs pricing) |
| --- | --- | --- |
| `POST /company/identify` body `{"names": [...]}` or `{"domains": [...]}` (one identifier type per request, up to 25 values) | Resolve the applicant by name and by domain separately | Free per the handbook (docs pricing page lists 0.2 per match; confirm with x-credits-used) |
| `POST /company/enrich` with field groups `basic_info, headcount, locations, taxonomy, people, hiring, employee_reviews, web_traffic, news` | Headcount and history, offices, industry, founding year, leaders, signals | 2 to 9 credits per record |
| `POST /person/search` | Confirm named directors work at the company | 0.03 per result |
| `POST /web/search/live` with `sources: ["web", "news"]` | First fallback and news of incidents | 1 credit per started 10 results |
| `POST /web/enrich/live` (up to 10 URLs) | Fetch a page for a SAFE judgment | 1 credit per page |
| `POST /watch/company` and `POST /watch/company/{id}/test` | Mid-term change demo; test delivery is free | 5 credits per notified company |

Identify example (from the handbook):

```bash
curl --request POST --url https://api.crustdata.com/company/identify \
  --header "authorization: Bearer $CRUSTDATA_API_KEY" \
  --header 'content-type: application/json' \
  --header 'x-api-version: 2025-11-01' \
  --data '{ "domains": ["crustdata.com"] }'
```

Identify notes from the docs: name lookups can return several matches and "the first match is not always the right one"; compare `primary_domain` and `employee_count_range`. No match returns 200 with empty matches (handle 404 too).

Enrich notes: request each field group explicitly; the default returns only `basic_info`. Headcount includes growth keys (mom, qoq, six_months, yoy, two_years).

Do not use the `professional_network ... /live` endpoints: they are plan-gated.

### Adapter contract (api/app/adapters/crustdata.py)

- One async httpx client with a 10 second timeout.
- tenacity: retry on timeouts, connection errors and 429; wait exponential with jitter, max 4 attempts, respect `x-ratelimit-reset`.
- Cache by (endpoint, normalised body) in SQLite with fetched_at; serve cache when the call fails.
- Every response stored raw with its SHA-256 (snapshot hash) for the signed record.
- Fault injection: if `crustdata_timeout`, `crustdata_429`, `crustdata_nonsense` or `crustdata_402` is in `ASSAY_FAULTS`, raise or return the matching failure.

## Fallback chain (in order)

1. **Crustdata web search** (`/web/search/live`), judged SAFE-style.
2. **SearXNG** on Azure (see INFRA.md): `GET $SEARXNG_URL/search?q=...&format=json`. JSON must be enabled in settings.yml (`search: formats: [html, json]`); an unset format returns 403. Cloud IPs get throttled by upstream engines, so an empty result means unverifiable, never a reason to guess.
3. **crawl4ai** on the company's own site (domain from Identify or the submission): fetch the home, about, contact and careers pages as Markdown; look for office addresses, team size statements and founding year.
4. **GLEIF** for legal name and registered address. The LEI web search is free with no registration; API documentation is linked from https://www.gleif.org/en/lei-data/gleif-api. Many small Indian companies have no LEI, so a miss is neutral.

Each fallback observation carries its own source weight (MATH.md section 3).

## Documents: docling

`pip install docling`. Converts PDF, DOCX, XLSX, EML, HTML and images to Markdown or JSON, and runs offline. Use it for the proposal form PDF, the location spreadsheet and the broker email. Then send the Markdown to the LLM for structured claim extraction.

## LLM

The LiteLLM Python SDK (`pip install litellm`, MIT), so any provider works. All calls go through `app/adapters/llm.py` using `litellm.acompletion(model=..., api_key=..., messages=..., temperature=0, timeout=30)`.

- **Bring your own key.** The model is a LiteLLM `provider/model` string (for example `openai/gpt-4o-mini`, `anthropic/claude-...`, `gemini/gemini-...`, `groq/...`). The user sets it and their key in the web Settings panel; the browser sends them per request in `X-Assay-LLM-Model` and `X-Assay-LLM-Key`. The key is passed to LiteLLM as `api_key` and nowhere else.
- **Server default.** `LLM_MODEL` and `LLM_API_KEY` in `.env` are used only when no user key is sent (our demo).
- **Structured output.** `litellm.supports_response_schema(model=...)` decides: if true, `response_format={"type": "json_schema", "json_schema": {"name": ..., "schema": ..., "strict": true}}`; otherwise `response_format={"type": "json_object"}` with the schema in the prompt, Pydantic validation, and one repair retry.
- **Errors.** `litellm.AuthenticationError` is not retried and surfaces as "LLM key rejected by provider"; `Timeout`, `RateLimitError` and `APIConnectionError` retry with jittered backoff. Faults `llm_bad_key` and `llm_timeout` inject these for the chaos suite.

Four uses only: claim extraction (structured output into a Pydantic schema), atomic claim decomposition, SAFE query writing and support judgment, and writing reasons, the quote letter and the broker question from fact ids. Temperature 0. Every output references fact ids; the issue step rejects any sentence without one.

## OpenSanctions screening

The hosted matching API requires an API key. Assay downloads the public [`sanctions/targets.simple.csv` export](https://data.opensanctions.org/datasets/latest/sanctions/targets.simple.csv) on first use without an account or credentials. The CSV provides names, aliases, entity types, IDs and source lists across the consolidated sanctions collection.

- The cache defaults to `api/data/sanctions/`. Set `ASSAY_SANCTIONS_CACHE_DIR` to override it. To fetch a newer release, remove the cached CSV before the next run.
- `ASSAY_OFFLINE=1` skips screening. `ASSAY_FAULTS=sanctions_timeout` simulates a download timeout when the cache is empty. The decision records either the release screened or the reason for the skip or failure.
- Names are compared locally using exact normalized equality and RapidFuzz token-set scores of at least 92. A hit triggers a referral for human review.
- The bulk dataset is **CC BY-NC 4.0**, non-commercial use only. [OpenSanctions bulk documentation](https://www.opensanctions.org/docs/bulk/updates/)

## Stretch: x402 testnet premium

x402 (https://github.com/coinbase/x402): the server replies 402 with a `PAYMENT-REQUIRED` header, the client retries with `PAYMENT-SIGNATURE`, the server verifies and settles through a facilitator, and returns `PAYMENT-RESPONSE`. Python: `pip install x402`. Use a testnet only, record the payment intent in the ledger before sending, and check it on resume so a premium is never paid twice. Build this only if everything else is green by 3:30.

## Not used today

dnstwist, Graphiti, Onyx, Splink (roadmap only), scispaCy (no medical records in scope).
