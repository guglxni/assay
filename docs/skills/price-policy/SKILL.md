---
name: price-policy
description: Price a group health policy on verified exposure with an explainable worksheet using ILLUSTRATIVE rates. Use when building api/app/pipeline/price.py and app/math/pricing.py.
---

# Price the policy

## Steps

1. Choose lives N from the headcount fact (MATH.md section 8): verified uses the claim; differs uses max(claim, observed × (1 - τ)) and forces a referral; unverifiable or stale uses the claim plus an uncertainty loading.
2. Load `rates.yaml` (marked ILLUSTRATIVE): base rate by sum insured, industry factors, metro factor, size bands, expense loading, uncertainty loading per unverified material fact capped at 0.15.
3. Location factor: share of verified offices in metro cities times the metro uplift.
4. Compute each factor as a worksheet row `{factor, value, fact_id, source}`.
5. Multiply, round the final premium to the nearest Rs 100, never intermediate values.
6. For a referral, compute the premium with the most material uncertain fact at its claimed and at its observed value; the fact with the largest difference becomes the one question.

## Rules

- No number comes from the LLM.
- Every row shows "Illustrative rate".
- Version the rate table (`rates_version`) and store it on the quote.

## Done when

The Pune clean sample produces the worksheet in the unit test, and changing the headcount fact changes the premium as expected.
