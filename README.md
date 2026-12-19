# Assay

**Assay checks every claim in a group health submission against live company data, prices the policy and explains every number, and hands a person only the cases it cannot verify.**

Built for ContextCon Build (Bengaluru, 19 Dec 2026). Tracks: Underwriting plus Messy data.

> Status: under construction today. Sections below fill in as the build lands.

## Problem

Underwriters re-key and check what a business says about itself, and much of it goes unchecked. Verisk analyses put four-year premium leakage at $4.5 billion in commercial property and $6.4 billion in commercial auto, and name employee count and revenue as often inaccurate. Group health is priced per employee, so a wrong headcount is a wrong premium.

## What Assay does

1. Reads a messy broker submission (email, PDF proposal form, location spreadsheet, pasted text) and extracts every claim with where it came from.
2. Resolves the applicant to one company (Crustdata Identify, then Enrich).
3. Verifies each claim against Crustdata, then open fallbacks, and gives each fact one of five states: verified, differs, unverifiable, stale, conflicting.
4. Prices group health cover on verified exposure (rates are ILLUSTRATIVE).
5. Decides quote, refer or decline against a guidelines file, and lists the rule IDs that fired.
6. Issues a quote letter, a broker question draft and an Ed25519-signed, hash-chained decision record.

## What is new

- Claim-level verification with five explicit states and a source for every number, inspired by FActScore and SAFE.
- One company under two names stays one record, with a merge log.
- Prices computed in code from verified exposure; the model only reads and writes.
- A ledger that resumes after a crash and never issues or pays twice.
- Bring your own LLM key: any provider through LiteLLM, key kept in the browser.

## Who pays

MGAs and insurers' SME desks, per verified submission. Brokers, as a pre-flight check.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it

See [CLAUDE.md](CLAUDE.md) for commands. Live URL: TBD.

## How we tested it

TBD (unit tests, chaos suite, hand-labelled accuracy table).

## Models and tools

TBD. Open source used: [REUSED.md](REUSED.md). Build log: [NOTES.md](NOTES.md).

## What is next

Member-list deduplication with Splink, continuous re-underwriting with Crustdata watchers, claim verification for group policies, and filed rate tables per insurer.

## License

MIT
