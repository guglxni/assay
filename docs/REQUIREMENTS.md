# REQUIREMENTS, mapped to the five judging criteria

Criteria from the handbook: End-to-end execution 25, Facts and verification 20, Robustness and edge cases 20, Customer value and idea 20, Demo and understanding 15.

## Functional

| ID | Requirement | Criterion | Priority |
| --- | --- | --- | --- |
| F1 | Accept .eml, PDF, XLSX, CSV and pasted text in one submission | End-to-end, Robustness | Must |
| F2 | Extract atomic claims with provenance (file, page or cell, quote) | Facts | Must |
| F3 | Flag claims where the submission contradicts itself | Robustness | Must |
| F4 | Resolve the applicant to one company by name and by domain; record merges | Facts ("one company under two names stays one record") | Must |
| F5 | Verify headcount, offices, industry, founding year and directors with Crustdata | Facts | Must |
| F6 | Fall back to Crustdata web search, SearXNG, crawl4ai and GLEIF when Crustdata lacks a field or fails | Robustness, Facts | Must (SearXNG should) |
| F7 | Assign each fact one of five states with rule, confidence, source, fetch time | Facts | Must |
| F8 | Show "verified N of M claims" (FActScore-style) | Facts, Demo | Must |
| F9 | Price group health on verified exposure with a factor worksheet (ILLUSTRATIVE rates) | End-to-end, Facts | Must |
| F10 | Decide quote, refer or decline against guidelines.yaml | End-to-end | Must |
| F11 | For a referral, find the one question with the largest premium effect and draft the broker email | End-to-end, Value | Must |
| F12 | Write a quote letter where every factual sentence maps to a fact id | Facts | Must |
| F13 | Sign a canonical decision record with Ed25519 and verify it | Facts, Value | Must |
| F14 | Underwriter screen with click-through to each raw source and logged overrides | Demo, Facts | Must |
| F15 | Re-run a submission from verify when the broker answers | End-to-end | Should |
| F16 | Watcher test delivery turns into a mid-term change suggestion | Value | Should |
| F17 | Testnet premium payment via x402 and a policy certificate | End-to-end | Could |

## Non-functional

| ID | Requirement | Criterion |
| --- | --- | --- |
| N1 | A killed process resumes at the last unfinished step | Robustness |
| N2 | The same submission never yields two quotes, records or payments | Robustness ("never sends or pays twice") |
| N3 | Every external call has a timeout, retries on 429 and timeouts, and degrades to cache or fallback | Robustness |
| N4 | Text in documents and pages cannot change guidelines, rates or decisions | Robustness, Facts |
| N5 | A judge's unseen company runs end to end in about a minute | End-to-end, Demo |
| N6 | Credits and LLM tokens per submission are logged and shown | Value (Cost track as a bonus) |
| N7 | Numbers are computed in code; the LLM writes words only | Facts |
| N8 | No real personal data stored; samples synthetic | Value, safety |
| N9 | Commit history starts after 11:00 AM; README and REUSED.md present | Eligibility |

## Acceptance tests

Each Must row has a test in `api/tests/` or `api/tests/chaos/` (TESTING.md). The demo video shows F1 to F14 and N1, N2, N5.
