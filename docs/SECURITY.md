# SECURITY

## Untrusted input

Everything that is not code or config is untrusted: submission files, broker emails, web pages, search results, and Crustdata responses.

- Extraction prompts wrap document text in a clearly delimited block and instruct the model to extract fields only. The schema has no field that can carry instructions.
- Guidelines, rates, tolerances and thresholds are loaded from `guidelines.yaml` and `rates.yaml` at startup and never from model output.
- The decision is computed in code. The LLM writes reasons from fact ids; any sentence without a fact id is dropped.
- SAFE-style judgments must quote a sentence found verbatim in the fetched page, or they are discarded.
- Test 7 in TESTING.md proves an injected instruction changes nothing. This follows the threat model in MCP Security Bench (https://arxiv.org/abs/2510.15994), where prompt injection in tool content is one of 12 attack types.

## Personal data (Presidio)

- Intake redacts emails, phone numbers, card and IBAN numbers, PAN, Aadhaar, passport and voter ids with Microsoft Presidio before text goes to the LLM or the ledger. PERSON names are redacted too. Because the small spaCy model can tag Indian place names as people, an allow-list of Indian cities and states plus every office city the submission itself lists is never redacted. Director and founder names are business information and are kept.
- An employee census sheet is aggregated at intake (headcount, age bands, locations); rows are never stored or logged.
- Raw upload bytes are blanked once intake has stored its claims.

## Prohibited rating factors

`guidelines.yaml` lists factors that may never be used to rate a group health policy (gender, religion, caste, health condition and others). `app/math/pricing.py` checks the rating factors in `rates.yaml` plus any extra factor against that list and raises `ProhibitedFactorError`; `tests/test_compliance.py` proves it.

## Personal data

- Samples are synthetic. Do not upload real employee lists or medical information.
- Group health submissions in real life contain employee ages and dependants; Assay today needs only counts. Do not request or store names, dates of birth or health conditions.
- Director names checked with Person Search are business information; keep only what the decision needs.
- Logs never contain API keys or full documents.

## Sanctions screening

- Assay matches the resolved company and up to five decision makers locally. The public dataset download carries no applicant or director names. The cache keeps only entity IDs, types, names, aliases and source lists.
- The signed decision records the dataset release or the reason screening was unavailable. A possible match goes to a person for review under `R-SANC-01`.
- OpenSanctions bulk data is licensed under **CC BY-NC 4.0** for non-commercial use only. [OpenSanctions licensing](https://www.opensanctions.org/docs/commercial/exemption/)

## Secrets

- `.env` and the signing key are in `.gitignore`. Check with `git status` before every push.
- The frontend never sees the Crustdata key or the server's default LLM key.

## User LLM keys (bring your own key)

- The user's key is typed into the Settings panel and kept in `sessionStorage` only (cleared when the tab closes). It is never put in a URL, cookie or localStorage.
- It travels per request in the `X-Assay-LLM-Key` header over the same origin or HTTPS, and the API passes it to LiteLLM as `api_key`.
- It is never written to the database, the ledger, SSE events, logs or error messages. The API holds it in memory for the run of that submission and drops it afterwards; a resume after a crash needs the key again (or the server default).
- A logging filter and the LLM adapter scrub the key from exception text and tracebacks (replaced with `[REDACTED]`). A test greps the database and captured logs for the key after a full run.
- CORS allows only the configured web origin (`ASSAY_CORS_ORIGINS`).
- Webhook deliveries are verified with the `x-crustdata-signature` HMAC before use.

## Money

- No real payments. The x402 stretch runs on a testnet, with the payment intent recorded before sending, so a retry never pays twice.
- The broker email is a draft with a Copy button; Assay does not send email.
