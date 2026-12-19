export const stepNames = ["intake", "resolve", "verify", "compare", "price", "decide", "issue"] as const;

export type StepName = (typeof stepNames)[number];
export type Status = "received" | "running" | "quoted" | "referred" | "declined" | "failed";
export type Outcome = "quote" | "refer" | "decline";
export type FactState = "verified" | "differs" | "unverifiable" | "stale" | "conflicting";
export type Source = "crustdata" | "crustdata_web" | "searxng" | "company_site" | "gleif";

export interface Score {
  verified: number;
  total: number;
  share: number;
  materiality_weighted: number;
}

export interface SubmissionSummary {
  submission_id: string;
  status: Status;
  applicant_name: string | null;
  received_at: string;
  outcome: Outcome | null;
  premium_inr: number | null;
  quote_id: string | null;
  score: Score | null;
}

export interface Step {
  name: StepName;
  status: "pending" | "running" | "done" | "error";
  attempt: number;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
  summary: unknown;
}

export interface Company {
  crustdata_company_id: number | string | null;
  name: string;
  primary_domain: string | null;
  resolution: { method: string; confidence: number | null; merge_log: Record<string, unknown>[] } | null;
}

export interface Provenance {
  file?: string | null;
  page?: number | null;
  sheet?: string | null;
  cell?: string | null;
  quote?: string | null;
  also_in?: unknown[];
  staff?: boolean | number | null;
  approximate?: boolean | null;
  variants?: unknown[];
}

export interface Claim {
  claim_id: string;
  field: string;
  claimed: unknown;
  material: boolean;
  provenance: Provenance | null;
  contradicts_claim_id: string | null;
}

export interface Observation {
  id: string | number;
  source: Source;
  endpoint: string | null;
  field_path: string | null;
  value: unknown;
  fetched_at: string | null;
  weight: number | null;
  confidence: number | null;
  snapshot_hash: string | null;
  support_quote: string | null;
  url: string | null;
}

export interface FactReference {
  fact_id: string;
  field: string;
  claimed_value: unknown;
  observed: unknown;
  state: FactState;
  source: Source | null;
  fetched_at: string | null;
}

export interface Fact extends FactReference {
  claim_id: string;
  material: boolean;
  rule: number;
  confidence: number | null;
  endpoint: string | null;
  field_path: string | null;
  snapshot_hash: string | null;
  support_quote: string | null;
  url: string | null;
  provenance: Provenance | null;
  observations: Observation[];
}

export interface Worksheet {
  rows: { factor: string; value: unknown; fact_id: string | null; source: string | null; note: string | null; illustrative: boolean }[];
  premium_inr: number | null;
  premium_unrounded: number | null;
  lives: number | null;
  referral_forced: boolean;
  rates_version: string | null;
  illustrative: boolean;
}

export interface DecisionRule {
  rule_id: string;
  outcome: Outcome;
  text: string;
  detail: unknown;
  facts: FactReference[];
}

export interface Question {
  fact_id: string;
  field: string;
  claimed: unknown;
  observed: unknown;
  state: FactState;
  delta_premium_inr: number | null;
  text: string;
}

export interface Decision {
  outcome: Outcome;
  rules_fired: DecisionRule[];
  question: Question | null;
}

export interface Artifacts {
  quote_id?: string | null;
  quote_letter_md?: string | null;
  broker_email_draft?: string | null;
  record_id?: string | null;
  writer?: unknown;
}

export interface Submission {
  submission_id: string;
  status: Status;
  received_at: string;
  applicant_name: string | null;
  files: { name: string; type: string; sha256: string; bytes: number }[];
  steps: Step[];
  company: Company | null;
  claims: Claim[];
  facts: Fact[];
  terms: Claim[];
  contradictions: { field: string; a: unknown; b: unknown; files: string[] }[];
  missing: string[];
  security_notes: { file: string; quote: string }[];
  score: Score | null;
  worksheet: Worksheet | null;
  decision: Decision | null;
  artifacts: Artifacts | null;
  llm_calls: { purpose: string; provider: string; model: string; prompt_version: string; mode: string; ok: boolean; error: string | null; at: string }[];
  credits_used_total: number | null;
}

export interface CreateSubmission {
  submission_id: string;
  idempotency_key: string;
  status: Status;
  existing: boolean;
}

export interface SignedRecord {
  record_id: string;
  record: unknown;
  record_json: string;
  sha256: string;
  signature_b64: string;
  public_key_b64: string;
  algorithm: string;
}

export interface RecordVerification { valid: boolean; sha256: string }

export interface AuditExport {
  chain: { seq: number; kind: string; prev_hash: string | null; entry_hash: string; at: string }[];
  chain_verify: { valid: boolean };
  signature_verify: unknown;
  verified: boolean;
}

export interface ChaosCase { case: string; injected: string; expected: string; passed: boolean; detail: string }
export interface ChaosResult { results: ChaosCase[]; passed: number; total: number }

export interface Health {
  ok: boolean;
  crustdata: string;
  credits_remaining: number | null;
  llm_server_default: boolean;
}
