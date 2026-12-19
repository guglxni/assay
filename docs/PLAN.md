# PLAN: 11:45 AM to 5:00 PM

Building began at 11:00. This plan starts at 11:45 with the repo created. Lanes: A = intake and resolve; B = verify, compare and price; C = ledger, decide, issue, robustness, UI, video. Solo: go top to bottom and take the cuts.

| Time (IST) | Lane | Build | Done when |
| --- | --- | --- | --- |
| 11:45 to 12:00 | All | Repo skeleton from AGENTS.md layout; `GET /account/credits` and one free `POST /company/identify` work; NOTES.md and REUSED.md committed | Key works, first commit pushed |
| 11:45 to 12:30 | C | Ledger tables and step runner with resume on boot; idempotency key on POST | Killing and restarting resumes a dummy pipeline |
| 11:45 to 12:30 | A | Intake: docling plus structured extraction to claims with provenance; the three samples in samples/ | Claims table for all three samples |
| 11:45 to 12:30 | B | Crustdata adapter with tenacity retries, cache, credits logging; Identify and Enrich | Pune sample resolves to one record with sourced fields |
| 12:30 to 12:45 | All | Wire intake to resolve to verify to a rough quote; **ring The Bell** | One request end to end |
| 12:45 to 1:00 | B | Compare: tolerance, five states, confidence, FActScore line | States show on the clean and messy samples |
| 1:00 to 1:45 | All | Lunch; one person tunes extraction prompts on the messy sample | Messy sample parses |
| 1:45 to 2:30 | B | Pricing worksheet from rates.yaml (ILLUSTRATIVE) | Premium with every factor |
| 1:45 to 2:30 | C | Decide against guidelines.yaml; quote letter; signed record; broker question draft | Quote, refer and decline all reachable |
| 2:30 | All | **Checkpoint: hardest case** (contradictory submission) shown to a mentor | Notes on what broke |
| 2:30 to 3:15 | C | Chaos suite: eight cases plus crash-resume and duplicate submit, pass table endpoint | All green |
| 2:30 to 3:15 | A | Fallback chain: Crustdata web search, SearXNG, crawl4ai, GLEIF; SAFE-style judge | Unknown company gives web-verified or unverified, never guessed |
| 3:15 to 4:00 | C | Underwriter evidence board, run view with live steps, failure tests page | One screen tells the story |
| 3:15 to 4:00 | B | Watcher test delivery to a mid-term change suggestion; re-run on broker answer | Changed fact demo works |
| 4:00 to 4:15 | All | Freeze features, fix bugs only | |
| 4:15 to 4:30 | All | **Dry run** on the front screen with DEMO.md | Clean run |
| 4:30 to 4:50 | C | Record the demo video (one take plus a backup); README from PROPOSAL.md and ARCHITECTURE.md; diagram link | Video uploaded, link open to anyone |
| 4:50 to 5:00 | All | Submit the form; resubmit if anything improves | Submitted before freeze |

## Cut order if behind

1. x402 testnet payment (stretch, never started unless all else is green by 3:30)
2. Watcher demo (say it is next)
3. Re-run on broker answer (keep the drafted question)
4. SearXNG (keep Crustdata web search and crawl4ai)
5. UI polish

Never cut: the ledger and resume, the five states with sources, the chaos suite, the video.

## Submission form fields to prepare during the day

Team name, members (Luma emails), one line, track (Underwriting plus Messy data), approaches considered (PRD.md table), what worked and what did not (NOTES.md), where it still needs a person (referrals), models and tools, repo link, anything written before 11:00 (the docs folder), demo video link, diagram link.
