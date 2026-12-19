# PRD: Assay

## One line

Assay turns a messy group health submission into a priced, explained quote, checking every claim against live company data, and hands a person only the cases it cannot verify.

## Tracks

Underwriting (02): "Decide whom to insure or lend to. Price a policy, assess a borrower, verify a claim. Every decision explained."
Messy data (09): "Unstructured, incomplete, conflicting or noisy data, the way businesses have it every day, and still do something useful with it."

The handbook's Underwriting sample request is the demo's spine, recast as group health cover:

> "A Pune logistics company applying for cover says it has 120 employees across three offices. Check that against public data, price the policy and give the reasons."

## The problem

- Commercial underwriters re-key and check what a business says about itself: headcount, locations, industry, age. Much of it is never checked. Verisk analyses cited by Rough Notes put four-year premium leakage at $4.5 billion in commercial property and $6.4 billion in commercial auto, and name employee count and revenue as often inaccurate in casualty lines (https://roughnotes.com/commercial-lines-premium-leakage-plugging-holes-better-data/).
- Group health cover is priced per employee, so a wrong headcount is a wrong premium, and a wrong location or industry changes the risk class.
- Submissions arrive as emails, PDFs and spreadsheets that disagree with each other.
- The handbook names Pibit.ai (YC W21) as the underwriting example: agents that read a broker's submission, assess the risk and take it to a quote. That is demand evidence that insurers pay for this job.

## Users

| User | Job | What they need from Assay |
| --- | --- | --- |
| SME underwriter at an insurer or MGA (primary) | Turn a submission into a quote, refer or decline | Every claim checked, a price with reasons, the exceptions only |
| Broker (secondary) | Get a quote fast without back-and-forth | One precise question when something is missing, a quote letter |
| Underwriting manager | Audit decisions | A signed record per decision with sources and the rule that fired |

## Buyer and pricing story

- Sold to MGAs and SME desks at insurers, priced per verified submission.
- A broker "pre-flight" tier: brokers run Assay before submitting, so submissions stop bouncing.
- Continuous re-underwriting: watchers on bound policies replace part of the yearly premium audit with alerts when headcount or locations change.

## Scope for today (must)

1. Intake from `.eml`, PDF, spreadsheet or pasted text, with per-claim provenance and self-contradiction flags.
2. Entity resolution to one Crustdata company, by name and by domain; unresolved means "could not verify".
3. Verification of headcount, office locations, industry, founding year and named directors against Crustdata, then the fallback chain.
4. Five fact states with source, fetch time, rule, and confidence.
5. FActScore-style "verified N of M claims" line.
6. Group health pricing on verified exposure from an ILLUSTRATIVE rate table, with every factor shown.
7. Quote, refer or decline against `guidelines.yaml`; referral packet with the one question that would change the result; a drafted broker email for that question.
8. Quote letter and an Ed25519-signed decision record with the snapshot hashes.
9. Durable ledger: crash-resume, idempotent quote ids.
10. Chaos suite of eight failure cases, runnable live with a pass table.
11. Underwriter screen: claimed vs observed with click-through to source.

## Should (if time)

- Re-run on broker answer: paste the broker's reply and the submission re-prices.
- Crustdata watcher test delivery shown as a mid-term change suggestion.
- SAFE-style search verifier for facts Crustdata lacks.

## Could (stretch)

- x402 testnet premium payment and a policy certificate.
- Graphiti or another store for guideline history.

## Out of scope today

- Real rating plans, filed rates or actuarial pricing.
- Medical records or claims data of any person. Healthcare appears only as the policy line.
- Sending real email or real money.

## Success measures for the demo

- An unseen company named by a judge goes from request to quote or referral in under about a minute.
- At least 80% of claims in the clean sample verify; every unverifiable claim is labelled, none guessed.
- All eight chaos cases pass live, and a killed process resumes without a second quote.

## Approaches considered (for the submission form)

| Approach | Why not, or why yes |
| --- | --- |
| Chat assistant over Crustdata MCP | Fast to build but a chat window, which the judges mark down; no ledger, no idempotency |
| LLM decides everything end to end | Unexplainable prices, non-deterministic, fails Facts and Robustness |
| Rules plus LLM for language only, with a durable ledger (chosen) | Deterministic numbers, explainable, resumable; the LLM does extraction, decomposition and writing |
| Trained risk model | No labels available today; would claim accuracy we cannot show |
