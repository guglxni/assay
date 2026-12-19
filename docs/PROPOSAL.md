# PROPOSAL: Assay

**Assay checks every claim in a group health submission against live company data, prices the policy and explains every number, and hands a person only the cases it cannot verify.**

Tracks: Underwriting plus Messy data.

## Problem

Underwriters re-key and check what a business says about itself, and much of it goes unchecked. Verisk analyses put four-year premium leakage at $4.5 billion in commercial property and $6.4 billion in commercial auto, and name employee count and revenue as often inaccurate (Rough Notes). Group health is priced per employee, so a wrong headcount is a wrong premium.

## Who pays

MGAs and insurers' SME desks, per verified submission. Brokers, as a pre-flight check. The handbook's own example, Pibit.ai, shows insurers pay for agents that take a submission to a quote.

## What is new

- Claim-level verification with five explicit states and a source for every number, inspired by FActScore and SAFE.
- One company under two names stays one record, with a merge log.
- Prices computed in code from verified exposure; the model only reads and writes.
- A ledger that resumes after a crash and never issues or pays twice.
- Healthcare without medical data: the policy line is group health, the evidence is company data.

## Why now

Agents are starting to buy for businesses, and insurance sold inside a checkout must be underwritten in seconds. Live company data through APIs (Crustdata: 1B+ people and 200M+ companies, per the handbook) makes verification instant instead of a back-office task.

## What is next

Member-list deduplication with Splink, continuous re-underwriting with Crustdata watchers, claim verification for group policies, and filed rate tables per insurer.
