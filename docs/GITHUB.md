# GITHUB: how the repo is run

Repo: https://github.com/guglxni/assay (private while building, public before submission).
Board: "Assay build" project (Todo, Doing, Done). Move cards with `scripts/board.sh <issue> <Todo|Doing|Done>`.

## Labels

| Label | Meaning |
| --- | --- |
| `lane:A-intake` | Intake, extraction, resolve, fallbacks |
| `lane:B-verify-price` | Verify, compare, pricing, watcher |
| `lane:C-ledger-ui` | Ledger, decide, issue, chaos, UI, video |
| `compliance` | Audit, PII, rule provenance, prohibited factors |
| `chaos` | Failure tests |
| `docs` | Documentation, CI and CD |
| `stretch` | Only if everything else is green |
| `priority:must` | Never cut |
| `priority:cut-if-late` | Follows the cut order in docs/PLAN.md |

## Milestones

| Milestone | Due (IST) | Scope |
| --- | --- | --- |
| Bell 12:45 | 19 Dec 12:45 | Skeleton, ledger, intake, Crustdata adapter, BYOK LLM, CI, first end-to-end run |
| Checkpoint 2:30 | 19 Dec 14:30 | Compare, pricing, decide and issue, compliance upgrades, CD |
| Code freeze 5:00 | 19 Dec 17:00 | Chaos suite, fallbacks, frontend, demo, submission, stretch |

## Issues

One issue per row of docs/PLAN.md, plus one per upgrade (LiteLLM BYOK, each compliance item, CI, CD). Each issue body carries the plan's "Done when" as a checklist.

## Branches and pull requests

1. Comment on the issue and move its card to Doing when you start.
2. Branch from `main`: `feat/<issue-number>-<slug>` (use `fix/` for bugs, `docs/` for doc-only work).
3. Conventional commits that reference the issue, e.g. `feat(ledger): resume unfinished steps on boot (#2)`.
4. Open a PR from the template with `Closes #N`, the judging criterion it moves, and the tests run.
5. Merge with squash once CI is green. Solo build, so no required review, but CI must pass.
6. Comment on the issue with what landed and move the card to Done.
7. Keep NOTES.md and REUSED.md current in the same PR.

Never commit `.env`, keys or `*.db`. The `secrets` CI job runs gitleaks over the full history.
