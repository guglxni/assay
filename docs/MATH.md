# MATH: how Assay computes every number

Everything here is computed in `api/app/math/`. The LLM never produces a number, a state or a decision. All rates are **ILLUSTRATIVE** and must be labelled so wherever they appear.

## 1. Notation

| Symbol | Meaning |
| --- | --- |
| c | A claimed value from the submission (for example, 120 employees) |
| o | An observed value from a source (for example, Crustdata headcount 142) |
| d | Relative difference between claim and observation |
| τ | Tolerance for a field (headcount 0.20, office count 0, founding year 1 year) |
| w_s | Weight of a source |
| Δt | Age of an observation in days |
| T | Freshness half-life in days |
| q | Confidence of one observation, in [0, 1] |

## 2. Relative difference and tolerance

For numeric fields:

d = |c - o| / max(o, 1)

A claim "agrees" with an observation when d ≤ τ. Headcount from any public source is an estimate, so τ for headcount is wide (0.20 by default, set in guidelines.yaml). Categorical fields (industry, city) agree on a normalised exact match or a RapidFuzz token_set_ratio of at least 90.

## 3. Observation confidence

q = w_s × f(Δt)

f(Δt) = 2^(-Δt / T), with T = 180 days by default.

Default source weights (in `guidelines.yaml`, tune and say so in NOTES.md):

| Source | w_s |
| --- | --- |
| GLEIF registry (legal name, registered address only) | 0.95 |
| Crustdata structured field (Enrich, Identify) | 0.90 |
| Company's own website via crawl4ai | 0.75 |
| Web search result judged supportive (Crustdata web search or SearXNG), SAFE-style | 0.60 |
| Broker's own claim (never counts as verification) | 0.00 |

These weights are design choices, not measured values. The calibration check in section 9 is how you test them on the day.

## 4. The five fact states

Given a claim and its set of observations O (each with value o_i and confidence q_i), evaluated in this order:

1. **unverifiable**: O is empty, or every q_i < 0.5.
2. **stale**: the best observation is older than the freshness window (`ASSAY_FRESHNESS_DAYS`, default 90) and no fresher one exists.
3. **conflicting**: at least two observations with q ≥ 0.7 disagree with each other beyond τ.
4. **verified**: the highest-confidence observation agrees with c (d ≤ τ) and q ≥ 0.7.
5. **differs**: the highest-confidence observation disagrees with c (d > τ) and q ≥ 0.7.

Store the rule number that fired with each fact. The UI shows it as the reason.

## 5. Submission verification score (FActScore-style)

Inspired by FActScore (Min et al. 2023, https://arxiv.org/abs/2305.14251): split the submission into atomic claims A and count the share supported by a reliable source.

S = (1 / |A|) × Σ_{a in A} 1[state(a) = verified]

Show it as "verified 14 of 17 claims". Also compute a materiality-weighted version, where m_a is 3 for rating factors (headcount, industry, locations), 2 for identity facts (legal name, founding year), 1 for others:

S_m = Σ m_a × 1[verified] / Σ m_a

Apply the same split to the generated quote letter: every factual sentence must map to a fact id; a sentence with no fact id is removed before issue.

## 6. Search-based verification (SAFE-style)

From SAFE (Wei et al. 2024, https://arxiv.org/abs/2403.18802): for an atomic claim, the LLM writes up to 3 search queries, the system runs them (Crustdata web search, then SearXNG), and the LLM judges each result as supports, refutes or irrelevant, quoting the sentence it relied on. SAFE agreed with human annotators about 72% of the time, so a SAFE-only observation gets w_s = 0.60 and is labelled "web-verified, lower confidence". If the quoted sentence is not found verbatim in the fetched page, discard the judgment.

### Agent stopping rule and credit budget

The verifier applies the same confidence decay, freshness, tolerances and comparison thresholds after each accepted observation. It stops with `settled` when that math yields `verified`, `differs` or `conflicting`. Stale and lower-confidence observations remain available to Compare while the search continues. When searching stops without strong evidence, Compare applies the existing stale or unverifiable rule.

`ASSAY_AGENT_MAX_STEPS` defaults to six tool steps per claim, including the first structured lookup. `ASSAY_AGENT_CREDIT_BUDGET` defaults to 16 Crustdata credits per claim. A new paid tool requires room for its list-price allowance across all four adapter attempts. The reservation carries across restarts. A fresh cache hit or a prior completed shared Enrich costs zero, while a live or interrupted request consumes the allowance or reported spend, whichever is larger. The trace shows the provider-reported credits, with `null` when unavailable. Resolution and the fixed verification path stay outside this agent budget.

The other terminal reasons are `max_steps` when the configured limit is reached, `budget` when the next paid tool cannot fit, `no_tools` when there is no suitable tool or model, and `error` for unusable tool calls or source failures that prevent further progress.

## 7. Entity resolution score

Crustdata Identify returns ranked matches with `confidence_score` (higher is better; 1.0 on exact domain and name matches per the docs). Accept the top match directly when confidence_score ≥ 0.9 and the domain from the submission equals the match's primary domain.

Otherwise score each candidate k:

s_k = 0.5 × name_sim + 0.3 × domain_match + 0.2 × location_match

- name_sim = RapidFuzz token_set_ratio(applicant name, candidate name) / 100, after removing "Pvt", "Ltd", "Private Limited", "LLP", punctuation
- domain_match = 1 if the registrable domains are equal, else 0
- location_match = 1 if the claimed city appears in the candidate's locations, else 0

When the submission claims no domain, the domain term is unknown rather than a mismatch, so the score is renormalised: s_k = (0.5 × name_sim + 0.2 × location_match) / 0.7 (changed on the day; see NOTES.md).

Accept when the best s_k ≥ 0.8 and the gap to the second is ≥ 0.15. If two candidates are within 0.15, ask the LLM to choose with a structured explanation (Peeters, Steiner, Bizer 2023, https://arxiv.org/abs/2310.11244, found zero-shot LLM matchers competitive and able to explain decisions). Store the explanation in the merge log. If no candidate reaches 0.6, the company is unresolved and every Crustdata-dependent claim is unverifiable.

Roadmap note for the README: for bulk vendor or member lists, Splink's Fellegi-Sunter model scores a pair as the sum of log(m_k / u_k) over agreeing fields; Ditto (https://arxiv.org/abs/2004.00584) reports 96.5% F1 on matching two company datasets.

## 8. Group health premium (ILLUSTRATIVE)

Exposure (lives) is chosen to avoid underpricing when the claim and data disagree:

- verified headcount: N = c
- differs: N = max(c, o_best × (1 - τ)) and the case is referred
- unverifiable or stale: N = c, and an uncertainty loading applies

Annual premium:

P = N × r_base(SI) × m_industry × m_location × m_size × (1 + L_uncertainty) × (1 + L_expense)

| Factor | ILLUSTRATIVE default | Source of the input |
| --- | --- | --- |
| r_base(SI) | Rs 6,000 per employee per year at Rs 3 lakh sum insured; Rs 8,500 at Rs 5 lakh | rates.yaml (made up for the demo) |
| m_industry | logistics 1.15, IT services 0.95, manufacturing 1.10, other 1.00 | verified industry |
| m_location | metro city office 1.10, other 1.00 (weighted by share of verified offices) | verified locations |
| m_size | under 50 lives 1.10, 50 to 499 lives 1.00, 500 and over 0.92 | N |
| L_uncertainty | 0.05 per unverifiable material fact, capped at 0.15 | fact states |
| L_expense | 0.15 | rates.yaml |

Show the worksheet as a table, one row per factor, each with its fact id and source. Round only the final premium (to the nearest Rs 100).

Worked example (Pune, ILLUSTRATIVE): claim 120 employees, Crustdata 142, τ = 0.20, d = 22/142 = 0.155, so verified and N = 120; logistics 1.15; two of three offices verified in metros, m_location = 1 + 0.10 × (2/3) = 1.067; m_size 1.00; one office unverifiable gives L_uncertainty 0.05; L_expense 0.15.
P = 120 × 6,000 × 1.15 × 1.067 × 1.00 × 1.05 × 1.15 = about Rs 10.66 lakh before rounding. Compute it in code; do not trust this hand figure.

## 9. Decision rule

From guidelines.yaml:

- **decline** when the company is unresolved and S_m < 0.5, or an exclusion fires (for example, an industry the guidelines exclude).
- **refer** when any material fact is differs or conflicting, or 0.5 ≤ S_m < 0.8, or N exceeds the authority limit.
- **quote** otherwise.

The "one question" in a referral is the unverified or differing material fact with the largest effect on P: compute P with that fact at its claimed value and at its observed value, and ask about the fact with the largest |ΔP|.

## 10. Calibration check (how you know it works)

Hand-label 30 facts across the samples and two real companies as true or false using the source pages. For each state, compute the share that is actually correct. Report a small reliability table and the Brier score

B = (1/n) Σ (q_i - y_i)^2

where y_i is 1 if the fact is correct. This is the "how you tested it" the judges ask for. If verified facts are less than about 85% correct, raise the q threshold for verified and say so.

## 11. Signed decision record

record = canonical JSON (sorted keys) of {submission_id, idempotency_key, company_id, facts with states and provenance, worksheet, decision, guideline_version, rates_version, issued_at}

snapshot_hash = SHA-256 of each raw source response, stored per observation

signature = Ed25519(private_key, SHA-256(record))

Verify endpoint recomputes the hash and checks the signature with the public key.
