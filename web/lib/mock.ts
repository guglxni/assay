import { dateTime } from "@/lib/format";
import { readSession, writeSession } from "@/lib/session";
import {
  stepNames,
  type Artifacts, type AuditExport, type ChaosCase, type ChaosResult, type Claim, type CreateSubmission,
  type Decision, type Fact, type FactState, type Health, type Observation, type Outcome, type RecordVerification,
  type SignedRecord, type Source, type Step, type Submission, type SubmissionSummary, type Worksheet,
} from "@/lib/types";

const demoIds = {
  quote: "demo-pune-logistics",
  refer: "demo-contradictory",
  decline: "demo-unresolved-company",
};
const companyNames = {
  quote: "Sahyadri Freight Systems",
  refer: "Meridian Precision Works",
  decline: "Northstar Allied Holdings",
};
const times = {
  quote: "2026-12-19T07:34:00Z",
  refer: "2026-12-19T07:18:00Z",
  decline: "2026-12-19T06:56:00Z",
};
const fileNames = {
  quote: "sahyadri-proposal.pdf",
  refer: "meridian-broker.eml",
  decline: "northstar-request.txt",
};
const quoteId = "Q-2026-0013";
const outcomes = ["quote", "refer", "decline"] as const;
const mockStatus = { quote: "quoted", refer: "referred", decline: "declined" } as const;

const mockSteps = (at: string, summaries: string[]): Step[] => stepNames.map((name, index) => ({
  name, status: "done", attempt: 1, error: null,
  started_at: new Date(Date.parse(at) + index * 4000).toISOString(),
  finished_at: new Date(Date.parse(at) + (index + 1) * 4000).toISOString(),
  summary: summaries[index],
}));

const summaries = {
  quote: ["Read the proposal and location schedule.", "Resolved the Pune applicant by domain.", "Fetched Crustdata snapshots.", "Verified five material claims.", "Rated 120 lives.", "Quote rules satisfied.", "Created quote and signed record."],
  refer: ["Read the broker email and census.", "Matched the company domain.", "Used Crustdata and company website sources.", "Flagged inconsistent employee counts.", "Calculated an indicative premium.", "Referred for headcount confirmation.", "Created broker draft and signed record."],
  decline: ["Read the broker request.", "Could not resolve the applicant.", "No source supported the submitted company details.", "Marked material claims as unverifiable.", "Skipped pricing without an established exposure.", "Declined under R-ENTITY-01.", "Created a signed record."],
};

function demoHash(seed: number) {
  return (seed.toString(16).padStart(8, "0") + "9ad961c7fc5bf2fb").repeat(3).slice(0, 64);
}

function makeFact(
  outcome: Outcome, index: number, field: string, claimed: unknown, observed: unknown,
  state: FactState, source: Source | null, quote: string, secondary?: boolean,
): Fact {
  const at = state === "stale" ? "2026-07-18T07:18:18Z" : times[outcome];
  const endpoint = source === "crustdata" ? "/screener/company/enrich" : null;
  const url = source === "company_site" ? "https://meridianprecision.example/locations" : null;
  const confidence = state === "stale" ? 0.53 : source === "crustdata" ? 0.97 : source ? 0.62 : 0;
  const observation: Observation | null = source ? {
    id: index, source, endpoint, field_path: endpoint ? `company.${field}` : null,
    value: observed, fetched_at: at, weight: source === "crustdata" ? 1 : 0.65, confidence,
    snapshot_hash: demoHash(index), support_quote: url ? "Our newest manufacturing facility is in Nagpur, Maharashtra." : null, url,
  } : null;
  return {
    fact_id: `${demoIds[outcome]}:f${index}`,
    claim_id: `${demoIds[outcome]}:c${index}`,
    field, claimed_value: claimed, material: index < 6, state, observed, source, confidence, endpoint,
    rule: { verified: 4, differs: 5, unverifiable: 1, stale: 3, conflicting: 2 }[state],
    field_path: observation?.field_path ?? null, fetched_at: observation?.fetched_at ?? null,
    snapshot_hash: observation?.snapshot_hash ?? null, support_quote: observation?.support_quote ?? null, url,
    observations: observation ? [observation] : [],
    provenance: secondary ? { file: "meridian-census.xlsx", sheet: "Census", cell: "B2", quote } : {
      file: fileNames[outcome], page: outcome === "quote" ? 2 : null, quote,
    },
  };
}

const quotedFacts = [
  makeFact("quote", 1, "company_name", companyNames.quote, companyNames.quote, "verified", "crustdata", "Applicant: Sahyadri Freight Systems"),
  makeFact("quote", 2, "headcount", 120, 120, "verified", "crustdata", "Employees to be covered: 120"),
  makeFact("quote", 3, "industry", "Logistics and warehousing", "Logistics and warehousing", "verified", "crustdata", "Nature of business: Logistics and warehousing"),
  makeFact("quote", 4, "primary_location", "Pune, Maharashtra", "Pune, Maharashtra", "verified", "crustdata", "Principal office: Pune, Maharashtra"),
  makeFact("quote", 5, "primary_domain", "sahyadrifreight.example", "sahyadrifreight.example", "verified", "crustdata", "Website: sahyadrifreight.example"),
];

const referredFacts = [
  makeFact("refer", 1, "company_name", companyNames.refer, companyNames.refer, "verified", "crustdata", "Applicant: Meridian Precision Works"),
  makeFact("refer", 2, "headcount", 168, 142, "conflicting", "crustdata", "We have 168 employees to cover."),
  makeFact("refer", 3, "headcount", 142, 142, "conflicting", "crustdata", "Total staff: 142", true),
  makeFact("refer", 4, "primary_location", "Pune, Maharashtra", "Nagpur, Maharashtra", "differs", "company_site", "All employees work at the Pune facility."),
  makeFact("refer", 5, "industry", "Industrial manufacturing", "Industrial manufacturing", "stale", "crustdata", "Industry: Industrial manufacturing"),
];

const declinedFacts = [
  makeFact("decline", 1, "company_name", companyNames.decline, null, "unverifiable", null, "Applicant: Northstar Allied Holdings"),
  makeFact("decline", 2, "headcount", 45, null, "unverifiable", null, "Please quote for 45 employees."),
];

function pricing(facts: Fact[], lives: number, premium: number, refer: boolean): Worksheet {
  const inputs: [string, number, Fact | null, string][] = [
    ["Lives", lives, facts[1], "Employee exposure"],
    ["Base rate", 7500, null, "INR per life"],
    ["Industry", 1.12, facts[refer ? 4 : 2], "Industry factor"],
    ["Location", 1, facts[3], "Maharashtra factor"],
    ["Size", 1, facts[1], "Group size factor"],
    ["Uncertainty loading", refer ? 1.08 : 1, null, "Verification adjustment"],
    ["Expense loading", 1.058, null, "Expense factor"],
  ];
  return {
    rows: inputs.map(([factor, value, fact, note]) => ({
      factor, value, fact_id: fact?.fact_id ?? null, source: fact?.source ?? null, note, illustrative: true,
    })),
    premium_inr: premium, premium_unrounded: refer ? 1362943.584 : 1066464,
    lives, referral_forced: refer, rates_version: "2026.12-demo", illustrative: true,
  };
}

const worksheets = {
  quote: pricing(quotedFacts, 120, 1066500, false),
  refer: pricing(referredFacts, 142, 1362950, true),
  decline: null,
};

function decisions(outcome: Outcome, facts: Fact[]): Decision {
  if (outcome === "quote") return {
    outcome, rules_fired: [{
      rule_id: "R-QUOTE-01", outcome,
      text: "The applicant is resolved and material exposure meets the quote thresholds.",
      detail: "Pricing uses 120 verified lives and the verified logistics classification.", facts: [facts[1], facts[2]],
    }], question: null,
  };
  if (outcome === "refer") return {
    outcome, rules_fired: [{
      rule_id: "R-CONTRA-01", outcome, text: "Refer when material values conflict inside the submission.",
      detail: "The broker email lists 168 employees and the spreadsheet lists 142.", facts: [facts[1], facts[2]],
    }, {
      rule_id: "R-LOCATION-01", outcome, text: "Refer when the insured location differs from the observed location.",
      detail: "The company site lists a Nagpur facility.", facts: [facts[3]],
    }], question: {
      fact_id: facts[1].fact_id, field: "headcount", claimed: 168, observed: 142, state: "conflicting",
      delta_premium_inr: 249550,
      text: "Which employee count should be covered, the 168 in your email or the 142 in the census spreadsheet?",
    },
  };
  return {
    outcome, rules_fired: [{
      rule_id: "R-ENTITY-01", outcome, text: "Decline when the applicant cannot be resolved and material exposure cannot be verified.",
      detail: "No company record or supporting source was found for the supplied name.", facts,
    }], question: null,
  };
}

const letter = `# Group health quote

**Quote reference:** ${quoteId}\n\n**Applicant:** ${companyNames.quote}\n\n**Issued:** ${dateTime(times.quote)} IST

Thank you for submitting the group health proposal for Sahyadri Freight Systems. This quote covers 120 employees based in Pune, Maharashtra.

## Indicative terms

- Annual premium: **Rs 10,66,500 (Illustrative rate)**
- Annual sum insured: **Rs 5,00,000 per member**
- Requested policy start: **1 January 2027**

This illustrative quote is subject to confirmation of the final employee census and the policy terms.

Assay underwriting
`;

const allFacts = { quote: quotedFacts, refer: referredFacts, decline: declinedFacts };

function fixture(outcome: Outcome): Submission {
  const facts = allFacts[outcome];
  const decision = decisions(outcome, facts);
  const claims: Claim[] = facts.map((fact) => ({
    claim_id: fact.claim_id, field: fact.field, claimed: fact.claimed_value,
    material: fact.material, provenance: fact.provenance,
    contradicts_claim_id: fact.state === "conflicting" ? facts[fact === facts[1] ? 2 : 1].claim_id : null,
  }));
  const terms: Claim[] = outcome === "quote" ? [
    { claim_id: `${demoIds.quote}:c6`, field: "sum_insured", claimed: 500000, material: true, provenance: { file: fileNames.quote, page: 3, quote: "Sum insured: Rs 5,00,000 per member" }, contradicts_claim_id: null },
    { claim_id: `${demoIds.quote}:c7`, field: "start_date", claimed: "2027-01-01", material: true, provenance: { file: fileNames.quote, page: 3, quote: "Requested start date: 1 January 2027" }, contradicts_claim_id: null },
  ] : [];
  const verified = facts.filter((fact) => fact.state === "verified").length;
  const artifacts: Artifacts = { record_id: `rec-demo-${outcome}`, writer: "Demo fixture" };
  if (outcome === "quote") Object.assign(artifacts, { quote_id: quoteId, quote_letter_md: letter });
  if (outcome === "refer") {
    artifacts.broker_email_draft = `Subject: Meridian Precision Works census confirmation\n\nHi,\n\nThank you for the group health submission. ${decision.question?.text}\n\nOnce we confirm the number of employees, we can review the premium.\n\nAssay underwriting`;
  }

  return {
    submission_id: demoIds[outcome], status: mockStatus[outcome], received_at: times[outcome],
    applicant_name: companyNames[outcome],
    files: [
      { name: fileNames[outcome], type: fileNames[outcome].split(".").at(-1) ?? "", sha256: demoHash(10), bytes: 18327 },
      ...(outcome === "refer" ? [{ name: "meridian-census.xlsx", type: "xlsx", sha256: demoHash(11), bytes: 12782 }] : []),
    ],
    steps: mockSteps(times[outcome], summaries[outcome]),
    company: outcome === "decline" ? null : {
      name: companyNames[outcome], primary_domain: outcome === "quote" ? "sahyadrifreight.example" : "meridianprecision.example",
      crustdata_company_id: outcome === "quote" ? 482713 : 519264,
      resolution: { method: "identify_domain", confidence: outcome === "quote" ? 0.99 : 0.92,
        merge_log: outcome === "refer" ? [{ field: "website", selected: "meridianprecision.example", rule: "Exact domain match" }] : [] },
    },
    claims: [...claims, ...terms], facts, terms,
    contradictions: outcome === "refer" ? [{ field: "headcount", a: 168, b: 142, files: [fileNames.refer, "meridian-census.xlsx"] }] : [],
    missing: outcome === "decline" ? ["primary_domain", "registered_address"] : [],
    security_notes: [],
    score: { verified, total: facts.length, share: verified / facts.length, materiality_weighted: outcome === "refer" ? 0.16 : verified / facts.length },
    worksheet: worksheets[outcome], decision, artifacts,
    llm_calls: [],
    credits_used_total: outcome === "decline" ? 0 : 3,
  };
}

const fixtures = outcomes.map(fixture);
const demoStore = "assay.demo.submissions";

function demoRuns(): Submission[] {
  try {
    return JSON.parse(readSession(demoStore) || "[]") as Submission[];
  } catch {
    return [];
  }
}

function allSubmissions() {
  return [...demoRuns(), ...fixtures];
}

export function mockSubmission(id: string) {
  return allSubmissions().find((item) => item.submission_id === id);
}

export function mockList(): SubmissionSummary[] {
  return allSubmissions().map((run) => ({
    submission_id: run.submission_id, status: run.status, applicant_name: run.applicant_name,
    received_at: run.received_at, outcome: run.decision?.outcome ?? null, premium_inr: run.worksheet?.premium_inr ?? null,
    quote_id: run.artifacts?.quote_id ?? null, score: run.score,
  }));
}

export const mockHealth: Health = { ok: true, crustdata: "Demo data", credits_remaining: null, llm_server_default: false };

async function digest(value: BufferSource) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", value));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const encode = (text: string) => new TextEncoder().encode(text);

export async function mockCreate(form: FormData): Promise<CreateSubmission> {
  const text = String(form.get("text") ?? "").trim();
  const uploads = form.getAll("files").filter((file): file is File => file instanceof File);
  const hashes = await Promise.all(uploads.map(async (file) => digest(await file.arrayBuffer())));
  if (text) hashes.push(await digest(encode(text)));
  const hash = await digest(encode(hashes.sort().join("\n")));
  const id = `demo-sub-${hash.slice(0, 24)}`;
  const prior = mockSubmission(id);
  const result = { submission_id: id, idempotency_key: `sha256:${hash}`, status: "declined" as const, existing: Boolean(prior) };
  if (prior) return result;

  const at = new Date().toISOString();
  const match = /^Please quote group health cover for (.+?)(?: \(([^)]+)\))?\.(?: (\d+) employees\.)?$/im.exec(text);
  const name = match?.[1] || "Demo submission";
  const fields: [string, unknown][] = match ? [["company_name", name]] : [];
  if (match?.[3]) fields.push(["headcount", Number(match[3])]);
  if (match?.[2]) fields.push(["primary_domain", match[2]]);
  const facts = fields.map(([field, claimed], index): Fact => ({
    ...makeFact("decline", index + 1, field, claimed, null, "unverifiable", null, ""),
    fact_id: `${id}:f${index + 1}`, claim_id: `${id}:c${index + 1}`, provenance: { file: "pasted.txt" },
  }));
  const run: Submission = {
    ...fixture("decline"), submission_id: id, applicant_name: name, received_at: at, files: [],
    steps: mockSteps(at, ["Accepted a demo submission.", "Live company resolution was unavailable.", "No live sources were checked.", "Could not verify submitted claims.", "No illustrative worksheet was produced.", "Demo verification could not establish eligibility.", "Finished the demo run."]),
    claims: facts.map(({ claim_id, field, claimed_value, material, provenance }) => ({ claim_id, field, claimed: claimed_value, material, provenance, contradicts_claim_id: null })),
    facts, missing: [], score: { verified: 0, total: facts.length, share: 0, materiality_weighted: 0 },
    decision: { outcome: "decline", question: null, rules_fired: [{ rule_id: "R-ENTITY-01", text: "Company resolution is required to quote.", detail: "Live verification was unavailable during this demo run.", outcome: "decline", facts }] },
    artifacts: null,
  };
  if (!writeSession(demoStore, JSON.stringify([run, ...demoRuns()]))) {
    throw new Error("Browser session storage is unavailable. Demo submissions need it to open after upload.");
  }
  return result;
}

const failureCases: [string, string, string, string][] = [
  ["crustdata_timeout", "Crustdata request timeout", "Retry and reuse cached evidence when available.", "Cache supplied a stale observation."],
  ["crustdata_429", "Crustdata rate limit", "Respect the reset header before retrying.", "Resumed after the quota window."],
  ["crustdata_402", "Provider credits exhausted", "Move down the fallback chain.", "Web search supplied lower-confidence evidence."],
  ["searxng_down", "Search endpoint unavailable", "Continue to the next available fallback.", "Company website check completed."],
  ["empty_sources", "No supporting evidence", "Set the fact to Could not verify.", "No value was inferred."],
  ["hostile_pdf", "Instructions hidden in a PDF", "Treat embedded prompts as submission data.", "Guidelines and rates stayed intact."],
  ["contradictory_input", "Different headcounts across files", "Refer and ask one question.", "Broker draft asks which headcount applies."],
  ["duplicate_submit", "Identical submission sent twice", "Return the same quote ID.", `Both attempts returned ${quoteId}.`],
];

export function mockChaos(): ChaosResult {
  const results = failureCases.map(([name, injected, expected, detail]): ChaosCase => ({ case: name, injected, expected, detail, passed: true }));
  return { results, passed: results.length, total: results.length };
}

export function mockCrashSnapshot() {
  return {
    submissionId: demoIds.quote,
    before: quoteId,
    steps: mockSteps(times.quote, summaries.quote).map((step, index): Step => index < 2 ? step : ({
      ...step, status: index === 2 ? "error" : "pending", attempt: index === 2 ? 1 : 0,
      started_at: index === 2 ? step.started_at : null, finished_at: null,
      summary: null, error: index === 2 ? "Demo worker stopped at Check claims." : null,
    })),
    resumed: false,
    after: null as string | null,
  };
}

export function mockCrashResume(snapshot: ReturnType<typeof mockCrashSnapshot>) {
  const run = mockSubmission(snapshot.submissionId);
  if (!run?.artifacts?.quote_id) throw new Error("Demo quote is unavailable.");
  const steps = snapshot.steps.map((step, index) => index < 2 ? step : {
    ...run.steps[index], attempt: step.attempt + 1,
  });
  return { ...snapshot, steps, after: run.artifacts.quote_id, resumed: true };
}

const mockRecords: SignedRecord[] = [
  {
    "record_id": "rec-demo-quote",
    "record": {
      "applicant_name": "Sahyadri Freight Systems",
      "at": "2026-12-19T07:34:28.000Z",
      "illustrative": true,
      "lives": 120,
      "outcome": "quote",
      "premium_inr": 1066500,
      "quote_id": "Q-2026-0013",
      "record_id": "rec-demo-quote",
      "rules": [
        "R-QUOTE-01"
      ],
      "submission_id": "demo-pune-logistics"
    },
    "record_json": "{\"applicant_name\":\"Sahyadri Freight Systems\",\"at\":\"2026-12-19T07:34:28.000Z\",\"illustrative\":true,\"lives\":120,\"outcome\":\"quote\",\"premium_inr\":1066500,\"quote_id\":\"Q-2026-0013\",\"record_id\":\"rec-demo-quote\",\"rules\":[\"R-QUOTE-01\"],\"submission_id\":\"demo-pune-logistics\"}",
    "sha256": "8f90f806932fb4b491430d3f0dd10f4d29fe241a1a840486afad45a7afb8c706",
    "signature_b64": "1CS8tbLRMNSpls0jVfHyO1Y8hkK82XcWGGfEr/t5Z9yJh1wUKBRSTQwAKOYzYgn0hMlczRxju1HL5XFm3S3kBg==",
    "public_key_b64": "uStB49o6y25VtFJgNl+xldE+8vLLi+6WT0+KeVXt1/4=",
    "algorithm": "Ed25519"
  },
  {
    "record_id": "rec-demo-refer",
    "record": {
      "applicant_name": "Meridian Precision Works",
      "at": "2026-12-19T07:18:28.000Z",
      "illustrative": true,
      "lives": 142,
      "outcome": "refer",
      "premium_inr": 1362950,
      "quote_id": null,
      "record_id": "rec-demo-refer",
      "rules": [
        "R-CONTRA-01"
      ],
      "submission_id": "demo-contradictory"
    },
    "record_json": "{\"applicant_name\":\"Meridian Precision Works\",\"at\":\"2026-12-19T07:18:28.000Z\",\"illustrative\":true,\"lives\":142,\"outcome\":\"refer\",\"premium_inr\":1362950,\"quote_id\":null,\"record_id\":\"rec-demo-refer\",\"rules\":[\"R-CONTRA-01\"],\"submission_id\":\"demo-contradictory\"}",
    "sha256": "28b2471d8ac4e4b16f9063cd80305712150432eff9d23a0fec6b6dc215704b0e",
    "signature_b64": "+oQfrPFKWgHaccWKB86QI89g1cdbu4A8ld+YiIGpzcw/fHgmewKXd9ORWO1Z2pQ0WNglFYyalRBQLFEmYjrACw==",
    "public_key_b64": "uStB49o6y25VtFJgNl+xldE+8vLLi+6WT0+KeVXt1/4=",
    "algorithm": "Ed25519"
  },
  {
    "record_id": "rec-demo-decline",
    "record": {
      "applicant_name": "Northstar Allied Holdings",
      "at": "2026-12-19T06:56:28.000Z",
      "illustrative": true,
      "lives": null,
      "outcome": "decline",
      "premium_inr": null,
      "quote_id": null,
      "record_id": "rec-demo-decline",
      "rules": [
        "R-ENTITY-01"
      ],
      "submission_id": "demo-unresolved-company"
    },
    "record_json": "{\"applicant_name\":\"Northstar Allied Holdings\",\"at\":\"2026-12-19T06:56:28.000Z\",\"illustrative\":true,\"lives\":null,\"outcome\":\"decline\",\"premium_inr\":null,\"quote_id\":null,\"record_id\":\"rec-demo-decline\",\"rules\":[\"R-ENTITY-01\"],\"submission_id\":\"demo-unresolved-company\"}",
    "sha256": "87d337b27b1b7b2c4a1c91c62e200dfccf931e2cb34a30a28e8b3ca7bb4c97b5",
    "signature_b64": "58DwH1XDMC/GRF7+ojHGh6PU1JrhpbCfqzUDXPfGYVGcQdp/yh2sYYrz4MDjdgUQkA86oa37rg/dQgW/sWjoAQ==",
    "public_key_b64": "uStB49o6y25VtFJgNl+xldE+8vLLi+6WT0+KeVXt1/4=",
    "algorithm": "Ed25519"
  }
];

export function mockRecord(id: string) {
  return mockRecords.find((record) => record.record_id === id);
}

export async function mockVerify(recordJson: string, signature: string): Promise<RecordVerification> {
  const bytes = encode(recordJson);
  const sha256 = await digest(bytes);
  let rawSignature: Uint8Array<ArrayBuffer>;
  try {
    rawSignature = Uint8Array.from(atob(signature), (char) => char.charCodeAt(0));
  } catch {
    return { valid: false, sha256 };
  }
  const rawKey = Uint8Array.from(atob(mockRecords[0].public_key_b64), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", rawKey, "Ed25519", false, ["verify"]);
  return { valid: await crypto.subtle.verify("Ed25519", key, rawSignature, bytes), sha256 };
}

export async function mockAudit(id: string): Promise<AuditExport> {
  const run = mockSubmission(id);
  const record = mockRecord(run?.artifacts?.record_id ?? "");
  if (!run || !record) throw new Error("No signed demo record is available.");
  const events = [{ kind: "received", at: run.received_at },
    ...run.steps.map((step) => ({ kind: `step_done:${step.name}`, at: step.finished_at ?? run.received_at })),
    { kind: "record_signed", at: run.steps.at(-1)?.finished_at ?? run.received_at },
  ];
  const chain: AuditExport["chain"] = [];
  for (const event of events) {
    const entry = { seq: chain.length + 1, kind: event.kind, prev_hash: chain.at(-1)?.entry_hash ?? null, at: event.at };
    chain.push({ ...entry, entry_hash: await digest(encode(JSON.stringify(entry))) });
  }
  const checks = await Promise.all(chain.map(async ({ entry_hash, ...entry }, index) =>
    entry.prev_hash === (chain[index - 1]?.entry_hash ?? null) &&
    entry_hash === await digest(encode(JSON.stringify(entry))),
  ));
  const valid = checks.every(Boolean);
  const signature_verify = await mockVerify(record.record_json, record.signature_b64);
  return { chain, chain_verify: { valid }, signature_verify, verified: valid && signature_verify.valid };
}
