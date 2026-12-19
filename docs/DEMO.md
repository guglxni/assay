# DEMO: 3-minute script, video plan, judge questions

The judges first score every team from the demo video and repo (5:00 to 5:40 PM). The top 6 then demo live for 3 minutes plus 2 minutes of questions. Record the video at 4:30 using this same script.

## Script (3:00)

1. **0:00 to 0:20, the job.** "Underwriters spend hours checking what a business says about itself, and still miss a lot. Verisk estimates $10.9 billion of premium leakage over four years in commercial property and auto alone. Assay checks every claim in a submission against live company data, prices the policy and explains every number."
2. **0:20 to 1:00, the handbook's request.** Read it aloud: "A Pune logistics company says it has 120 employees across three offices. Check that against public data, price the policy and give the reasons." Drop in the broker email, PDF and spreadsheet for group health cover. The run view ticks through the steps. Show the evidence board: one company resolved, headcount 120 claimed vs Crustdata's figure within tolerance, two of three offices verified, one could not be verified, each with source and fetch time. Point at "Verified N of M claims".
3. **1:00 to 1:30, finished work.** Pricing tab: lives, illustrative base rate, industry and location factors, a 5% loading for the unverified office. Decision: quote. Open the quote letter (every sentence traceable) and the signed record; press Verify.
4. **1:30 to 2:10, beyond the prepared case.** Run the contradictory submission: contradictions flagged, refer, and the one question with its premium effect, drafted to the broker. Then the failure tests page: run all eight, all pass, including the PDF with hidden instructions that changes nothing. Kill the worker mid-run and resume: same quote id.
5. **2:10 to 2:40, an unseen company.** Ask a judge for any Indian company and a headcount. Type it in "Try a company". It resolves, verifies, and quotes or refers. If Crustdata lacks a field, the badge says "web-verified, lower confidence" or "Could not verify".
6. **2:40 to 3:00, close.** "Submission to explained quote in about a minute, a few Crustdata credits each, and a person only when the answer changes the price. Next: member-list deduplication with Splink and continuous re-underwriting with Crustdata watchers."

If something breaks live: say what should have happened, then show the next step (handbook advice).

## Compliance beat (15 seconds, inside step 3)

Open the Record tab: point at the guideline rule IDs that fired with their sources, the provider, model and prompt version on each LLM judgment, and "Audit chain verified". Say: "Rates never use prohibited factors; our tests check it."

## MCP demo

Register `http://localhost:8000/mcp` in Claude Code. Use the server default model or configure the two BYOK headers in the client. [MCP setup steps](../README.md#connect-an-mcp-client)

1. Call `verify_company_claims` for Dexters Logistics, domain `dexters.co.in`, with the broker's 120 employees and the Pune and Mumbai offices. Show a fact's state, source and fetch time.
2. Pass the returned `submission_id` to `get_quote`. Show the decision and quote ID and label any premium as illustrative. Repeat the verification with the same inputs and show that the submission and quote IDs match.
3. Pass that ID to `audit_export`. Show the signed record and the separate results for the signature and hash chain.

## Video plan (4:30 to 4:50)

- Screen record at 1080p with system audio off and a voice-over, or narrate live.
- One continuous take of steps 2 to 4 with the Pune and contradictory samples; then the chaos page.
- Keep under about 3 minutes. Upload unlisted, open to anyone with the link, paste into the form.
- Record a backup take immediately.

## Judge questions to prepare

| Question | Answer |
| --- | --- |
| Why trust Crustdata's headcount? | We do not treat it as truth. It is an observation with a tolerance band; a gap beyond it refers the case, it never silently overrides the broker. |
| Are these real rates? | No, the rates are illustrative and labelled. An insurer swaps in its filed rate table; the verification and worksheet stay. |
| What if the company is not in Crustdata? | Open fallbacks run; anything still unconfirmed is marked "Could not verify" and the case is referred. It never guesses. |
| What about prompt injection in documents? | Numbers and decisions are computed in code; the model only extracts and writes. Our failure test 7 shows an injected PDF changes nothing. |
| What happens after a crash? | Every step is in a SQLite ledger; restart resumes at the last step, and unique keys stop a second quote or payment. |
| Who pays for this? | MGAs and SME desks at insurers, per verified submission; brokers as a pre-flight check. Pibit.ai, named in the handbook, shows insurers already pay for submission-to-quote agents. |
| Approaches you rejected? | A chat assistant over the MCP server (no ledger, a chat window), an all-LLM pipeline (unexplainable, not repeatable), and a trained risk model (no labels today). |
| Hardest case? | The contradictory submission: picking which value to price on. We price on the higher defensible exposure and ask the one question that moves the premium most. |
| How did you test it? | Unit tests, ten failure and lifecycle tests, and 30 hand-labelled facts with a per-state accuracy table and Brier score. |

## Agentic verifier and search trace (live)

1. Open a run, for example Pune clean, and select the Mumbai office claim in the evidence table.
2. The inspector's **Search trace** lists each step the agent took: `crustdata_enrich` (shared, reused across claims), then `crustdata_web_search`, `crustdata_web_fetch`, `crawl_page` and `gleif_lookup`, each with its arguments, result, source link, credits and time.
3. Point at the stop reason. Headcount stops as "settled" after one step because Enrich gives `headcount.total` 141 within the 20% tolerance. Mumbai stops at the step limit with no strong source, so it stays "Could not verify". The model chose the tools; code decided the state.
4. Live check on 19 Dec 16:30: Pune clean gave refer, Rs 10,82,300 (illustrative), 4.4 Crustdata credits for the whole submission.

## A live agent calling Assay over MCP

1. Open `/agents` and press **Check connection**: it shows server Assay, protocol 2025-06-18 and the three tools.
2. In a terminal: `claude mcp add --transport http assay https://assay-api.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io/mcp`
3. Ask Claude Code: "Use assay to verify Dexters Logistics, dexters.co.in, 120 employees, offices in Pune and Mumbai, then get the quote." It calls `verify_company_claims` then `get_quote`; the quote id matches the REST run for the same input.
