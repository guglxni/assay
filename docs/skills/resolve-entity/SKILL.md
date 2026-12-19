---
name: resolve-entity
description: Resolve the applicant to exactly one Crustdata company, or mark it unresolved, keeping a merge log. Use when building api/app/pipeline/resolve.py.
---

# Resolve the applicant to one company

## Steps

1. Call `POST /company/identify` with `{"domains": [domain]}` if a domain was claimed, and separately with `{"names": [legal_name]}` (one identifier type per request; free per the handbook).
2. If the domain call returns a match with `confidence_score` of at least 0.9, accept it. Check the name call agrees; if it points to a different company id, record both in the merge log and flag a resolution conflict.
3. Otherwise score candidates (MATH.md section 7): 0.5 name similarity (RapidFuzz token_set_ratio after removing Pvt, Ltd, Private Limited, LLP and punctuation) + 0.3 domain match + 0.2 claimed city in candidate locations.
4. Accept if best is at least 0.8 and leads the next by 0.15. If two are within 0.15, ask the LLM to pick with a structured explanation (Peeters et al., https://arxiv.org/abs/2310.11244) and store it.
5. If no candidate reaches 0.6, the company is unresolved. Downstream, every Crustdata-dependent claim becomes unverifiable unless a fallback confirms it.
6. Retry with `exact_match: true` first for names, then without, per Crustdata's Identify docs. Handle empty matches with 200 and a 404.

## Rules

- "The first match is not always the right one" (Crustdata docs): always compare domain and size range.
- Two names for one company stay one record; write every merged alias to `resolutions.merge_log_json`.

## Done when

Pune samples resolve to the same company id; the unknown sample is unresolved with a clear reason.
