---
name: decide-and-issue
description: Decide quote, refer or decline from guidelines, write the letter and broker question from fact ids, and issue a signed, idempotent decision record. Use when building decide.py and issue.py.
---

# Decide and issue

## Steps

1. Load `guidelines.yaml`: tolerances, freshness window, authority limit on lives, excluded industries, thresholds for S_m (0.5 and 0.8).
2. Apply the rule in MATH.md section 9 in code. Record which rule fired.
3. Ask the LLM to write reasons, the quote letter and (for a referral) the broker email, passing only fact ids and their values. Each sentence must cite at least one fact id; drop sentences that do not.
4. Build the canonical record (sorted-key JSON) and sign its SHA-256 with Ed25519 (`cryptography`, Ed25519PrivateKey.sign).
5. Insert into `quotes` and `records` in one transaction. The unique keys on submission_id make a second issue fail; catch that and return the existing quote.
6. Mark the issue step done and emit the `issued` event.

## Rules

- The broker email is a draft. Never send.
- Stretch payment: write a `payments` row with status intent before calling x402; on resume, check that row first.

## Done when

Quote, refer and decline each appear on a sample, the record verifies, and submitting twice returns the same quote.
