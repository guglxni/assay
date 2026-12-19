# NOTES: build log

The handbook asks teams to keep notes of what they try and what works; the submission form asks for "approaches you considered" and "what worked and what didn't". Add a line every time you try something.

| Time | What we tried | Worked? | Why, and what we did next |
| --- | --- | --- | --- |
| 11:00 | Picked Underwriting plus Messy data; group health as the policy line | Yes | Sample request is Crustdata-shaped; per-employee pricing makes verified headcount matter |
| | | | |

## Approaches considered

| Approach | Promising because | Falls short because | Chosen? |
| --- | --- | --- | --- |
| Chat assistant over Crustdata MCP | Fast | A chat window; no ledger or idempotency | No |
| All-LLM pipeline | Flexible | Unexplainable, not repeatable | No |
| Rules and math in code, LLM for language, durable ledger | Explainable, resumable | More plumbing | Yes |
| Trained risk model | Could learn risk | No labels today | No |

## Hardest case so far

## What we left out and why
