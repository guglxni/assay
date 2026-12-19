# SECURITY

## Untrusted input

Everything that is not code or config is untrusted: submission files, broker emails, web pages, search results, and Crustdata responses.

- Extraction prompts wrap document text in a clearly delimited block and instruct the model to extract fields only. The schema has no field that can carry instructions.
- Guidelines, rates, tolerances and thresholds are loaded from `guidelines.yaml` and `rates.yaml` at startup and never from model output.
- The decision is computed in code. The LLM writes reasons from fact ids; any sentence without a fact id is dropped.
- SAFE-style judgments must quote a sentence found verbatim in the fetched page, or they are discarded.
- Test 7 in TESTING.md proves an injected instruction changes nothing. This follows the threat model in MCP Security Bench (https://arxiv.org/abs/2510.15994), where prompt injection in tool content is one of 12 attack types.

## Personal data

- Samples are synthetic. Do not upload real employee lists or medical information.
- Group health submissions in real life contain employee ages and dependants; Assay today needs only counts. Do not request or store names, dates of birth or health conditions.
- Director names checked with Person Search are business information; keep only what the decision needs.
- Logs never contain API keys or full documents.

## Secrets

- `.env` and the signing key are in `.gitignore`. Check with `git status` before every push.
- The frontend never sees Crustdata or LLM keys.
- Webhook deliveries are verified with the `x-crustdata-signature` HMAC before use.

## Money

- No real payments. The x402 stretch runs on a testnet, with the payment intent recorded before sending, so a retry never pays twice.
- The broker email is a draft with a Copy button; Assay does not send email.
