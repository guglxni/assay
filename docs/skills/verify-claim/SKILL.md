---
name: verify-claim
description: Verify each claim against Crustdata, then the fallback chain, and assign one of five fact states with provenance. Use when building verify.py and compare.py.
---

# Verify claims and assign states

## Steps

1. For a resolved company, call `POST /company/enrich` once with field groups `basic_info, headcount, locations, taxonomy, people, hiring, employee_reviews, web_traffic, news`. Cache by company id. Store the raw response SHA-256.
2. Map claims to fields: headcount to headcount.total; office to locations; industry to taxonomy; founded_year to basic_info year founded; director to people or a `POST /person/search` by name and company.
3. For each claim with no Crustdata value, or when Crustdata failed, run the fallback chain in order (INTEGRATIONS.md): Crustdata web search, SearXNG, crawl4ai on the company domain, GLEIF for legal name and address.
4. For web results, SAFE-style (https://arxiv.org/abs/2403.18802): the LLM writes up to three queries, then judges each result supports, refutes or irrelevant and quotes the sentence. Keep the judgment only if the sentence is found verbatim in the fetched page.
5. Create an observation per source with weight and confidence (MATH.md section 3).
6. Compute the state with the rules in MATH.md section 4, in order, and store the rule number.
7. Compute "verified N of M" and the materiality-weighted score.

## Rules

- Never infer a value. No source means unverifiable.
- A broker statement never verifies a claim.
- 401, 402, 403 are not retried; 429 and timeouts are, with backoff; then cache, then fallback.
- Every observation records source, endpoint, field path, value, fetched_at and snapshot hash.

## Done when

The evidence board shows a state, source and fetch time for every claim on all samples, and the chaos cases 1 to 4 and 8 pass.
