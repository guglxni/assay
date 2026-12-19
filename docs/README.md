# Assay: documentation suite

Assay is an underwriting agent. A broker sends a messy group health submission for a small or mid-size company. Assay extracts every claim, resolves the company to one record, checks each claim against live company data (Crustdata first, open fallbacks second), prices the policy on verified facts, explains every number with its source, and hands a person only the cases it cannot verify.

ContextCon Build, Bengaluru, Saturday 19 December 2026. Tracks entered: **Underwriting (02) plus Messy data (09)**. Code freeze 5:00 PM.

## Read in this order

| File | What it is for | Who reads it |
| --- | --- | --- |
| [AGENTS.md](AGENTS.md) | Rules for any coding agent working in this repo | Every agent, first |
| [CLAUDE.md](CLAUDE.md) | The same rules, in Claude Code's file name, plus commands | Claude Code |
| [PLAN.md](PLAN.md) | Hour-by-hour plan from 11:45 AM to 5:00 PM, lanes, cut list | The team |
| [PRD.md](PRD.md) | Product requirements: users, jobs, scope, success | Everyone |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Frontend, middleware, backend, data flow, sequence diagrams | Builders |
| [REQUIREMENTS.md](REQUIREMENTS.md) | Functional and non-functional requirements mapped to judging criteria | Builders, reviewers |
| [API.md](API.md) | Internal HTTP endpoints, request and response schemas, events | Frontend and backend |
| [DATA_MODEL.md](DATA_MODEL.md) | SQLite tables: submission ledger, claims, facts, provenance, quotes | Backend |
| [MATH.md](MATH.md) | Pricing, confidence, fact states, claim scoring, entity matching math | Backend |
| [RESEARCH.md](RESEARCH.md) | Each paper and what it changes in the build | Everyone, judges |
| [INTEGRATIONS.md](INTEGRATIONS.md) | Crustdata endpoints and headers, fallback chain, docling, x402 stretch | Backend |
| [REPOS.md](REPOS.md) | Every open source repo: verified link, license, gh clone, what to use | Builders |
| [INFRA.md](INFRA.md) | SearXNG on Azure with the az CLI, env vars, local run | Whoever owns infra |
| [DESIGN.md](DESIGN.md) | Visual design system: color, type, spacing, fact-state badges | Frontend |
| [FRONTEND.md](FRONTEND.md) | Pages, components, state, streaming, the underwriter screen | Frontend |
| [TESTING.md](TESTING.md) | The eight failure cases, crash-resume, idempotency, accuracy checks | Everyone |
| [SECURITY.md](SECURITY.md) | Prompt injection in documents, PII, secrets | Everyone |
| [CONFIG.md](CONFIG.md) | Templates for guidelines.yaml and rates.yaml (illustrative values) | Backend |
| [SAMPLES.md](SAMPLES.md) | The sample submissions to create today (all synthetic) | Lane A |
| [DEMO.md](DEMO.md) | 3-minute demo script, video plan, judge questions | Presenter |
| [PROPOSAL.md](PROPOSAL.md) | One-page pitch: problem, buyer, why now, why this approach | Presenter, README |
| [REUSED.md](REUSED.md) | Template for disclosing reused open source (the handbook requires it) | Repo root |
| [NOTES.md](NOTES.md) | Template for the build log the handbook asks for | Repo root |
| [skills/](skills/) | SKILL.md files: extract, resolve, verify, price, decide and issue | Coding agents |

## Copy into the new repo

The handbook requires a new public repo whose commit history starts after 11:00 AM. These docs are planning material, which the rules allow. Copy them into `docs/` in that repo, keep `AGENTS.md`, `CLAUDE.md`, `REUSED.md` and `NOTES.md` at the root, and list in the submission form ("Anything written before 11:00 AM?") that the docs folder was written as planning.

```bash
gh repo create assay --public --clone
cd assay
mkdir docs && cp -r /path/to/assay-docs/* docs/
mv docs/AGENTS.md docs/CLAUDE.md docs/REUSED.md docs/NOTES.md .
git add . && git commit -m "Add planning docs" && git push -u origin HEAD
```

## Ground rules that every file follows

- Underwriting plus Messy data is the entry. Healthcare is the sample policy line (group health cover), not a separate track.
- The original Assay is kept: verify a commercial submission against live company data, price it, explain it. Group health is the product line used in the demo because per-employee pricing makes verified headcount move the premium directly.
- Crustdata is the primary source and is optional for scoring. Every Crustdata gap falls back to open sources, and a fact found nowhere is marked unverified, never guessed.
- All rates are illustrative and labelled so. Assay is a demo, not a filed rating plan.
- Care Loop (guglxni/care-loop) is not reused: the rules require code written today, and it solves a different problem.
- No em dashes in any doc or UI string.
