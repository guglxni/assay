"use client";

import useSWR from "swr";
import { apiJson, apiPath, withDemo, ApiError, postJson } from "@/lib/api";
import {
  mockAnswer, mockAudit, mockChaos, mockCreate, mockHealth, mockList, mockPriorQuotes, mockRecord,
  mockSubmission, mockVerify, mockWatch,
} from "@/lib/mock";
import type {
  AnswerResult, AuditExport, BrokerAnswer, ChaosResult, CreateSubmission, Health, Outcome, PriorQuote,
  RecordVerification, SignedRecord, Submission, SubmissionSummary, WatchDelivery, WatchResult,
} from "@/lib/types";

export const listKey = "/api/submissions";
const healthKey = "/api/health";

export function useHealth() {
  return useSWR(healthKey, () => withDemo(() => apiJson<Health>(healthKey), () => mockHealth), {
    refreshInterval: 30000,
    shouldRetryOnError: false,
  });
}

export function useSubmissions() {
  return useSWR(listKey, () => withDemo(async () => {
    const rows = await apiJson<(SubmissionSummary & { id?: string })[]>(listKey);
    return rows.map((row) => ({ ...row, submission_id: row.submission_id ?? row.id ?? "", score: row.score ?? null }));
  }, mockList), { refreshInterval: 15000, shouldRetryOnError: false });
}

export function useSubmission(id: string) {
  return useSWR(apiPath(id), async () => {
    if (id.startsWith("demo-")) {
      const demo = mockSubmission(id);
      if (!demo) throw new ApiError("This demo submission is unavailable in this browser tab.", 404);
      return { data: demo, demo: true };
    }
    const row = await apiJson<Partial<Submission> & Pick<Submission, "submission_id" | "status" | "received_at">>(apiPath(id));
    const data: Submission = {
      ...row,
      revision: row.revision ?? 0,
      applicant_name: row.applicant_name ?? null,
      files: row.files ?? [], steps: row.steps ?? [], claims: row.claims ?? [], facts: row.facts ?? [],
      answers: row.answers ?? [], watch_events: row.watch_events ?? [],
      terms: row.terms ?? [], contradictions: row.contradictions ?? [], missing: row.missing ?? [],
      security_notes: row.security_notes ?? [], llm_calls: row.llm_calls ?? [],
      company: row.company ?? null, score: row.score ?? null, worksheet: row.worksheet ?? null,
      decision: row.decision ?? null, artifacts: row.artifacts ?? null, credits_used_total: row.credits_used_total ?? null,
    };
    return { data, demo: false };
  }, {
    shouldRetryOnError: false,
    dedupingInterval: id.startsWith("demo-") ? 200 : 2000,
    refreshInterval: (result) => result && isRunInProgress(result.data) ? (result.demo ? 300 : 5000) : 0,
  });
}

export function isRunInProgress(run: Submission) {
  return run.status === "running" || run.status === "received" || run.steps.some((step) => step.status === "running");
}

export function submit(form: FormData) {
  return withDemo(() => apiJson<CreateSubmission>(listKey, { method: "POST", body: form }), () => mockCreate(form));
}

export function resumeSubmission(id: string) {
  return apiJson<{ submission_id: string; status: Submission["status"] }>(`${apiPath(id)}/resume`, { method: "POST" });
}

export async function answerSubmission(id: string, answer: BrokerAnswer, demo: boolean): Promise<AnswerResult> {
  return demo ? mockAnswer(id, answer) : postJson(`${apiPath(id)}/answer`, answer);
}

export async function testWatchDelivery(id: string, delivery: WatchDelivery, demo: boolean): Promise<WatchResult> {
  return demo ? mockWatch(id, delivery) : postJson(`${apiPath(id)}/watch/test`, delivery);
}

interface RevisionRecord {
  revision?: number;
  quote_id: string;
  decision: { outcome: Outcome };
  worksheet: { premium_inr: number | null } | null;
}

export function usePriorQuotes(id: string, revision: number, recordId: string | null | undefined, demo: boolean) {
  const key = revision > 0 ? ["prior-quotes", id, revision, recordId, demo] : null;
  return useSWR<PriorQuote[]>(key, async () => {
    if (demo) return mockPriorQuotes(id);

    // The audit chain supplies record IDs for revisions that no longer appear in the submission view.
    const audit = await apiJson<AuditExport>(`/api/audit/${encodeURIComponent(id)}/export`);
    const recordIds = audit.chain.filter((entry) => entry.kind === "record" && entry.payload_json)
      .map((entry) => (JSON.parse(entry.payload_json!) as { record_id: string }).record_id);
    const current = recordIds.indexOf(recordId ?? "");
    if (current < 0) throw new Error("The current revision is missing from the audit chain.");
    return Promise.all(recordIds.slice(0, current).reverse().map(async (priorId) => {
      const { record } = await apiJson<{ record: RevisionRecord }>(`/api/records/${encodeURIComponent(priorId)}`);
      return { revision: record.revision ?? 0, quote_id: record.quote_id,
        outcome: record.decision.outcome, premium_inr: record.worksheet?.premium_inr ?? null };
    }));
  }, { shouldRetryOnError: false, keepPreviousData: true });
}

export function useRecord(recordId: string | null | undefined, demo: boolean) {
  const path = recordId ? `/api/records/${encodeURIComponent(recordId)}` : null;
  return useSWR(path, () => {
    if (!demo) return apiJson<SignedRecord>(path!);
    const record = mockRecord(recordId!);
    if (!record) throw new ApiError("This demo record is unavailable.", 404);
    return record;
  }, { shouldRetryOnError: false });
}

export function useAudit(id: string, ready: boolean, demo: boolean) {
  const path = `/api/audit/${encodeURIComponent(id)}/export`;
  return useSWR(ready ? path : null, () => demo ? mockAudit(id) : apiJson<AuditExport>(path), {
    shouldRetryOnError: false,
  });
}

export function verifyRecord(recordJson: string, signature: string, demo?: boolean) {
  const live = () => postJson<RecordVerification>("/api/records/verify", { record_json: recordJson, signature_b64: signature });
  const offline = () => mockVerify(recordJson, signature);
  if (demo === true) return offline().then((data) => ({ data, demo: true }));
  if (demo === false) return live().then((data) => ({ data, demo: false }));
  return withDemo(live, offline);
}

export function runChaos() {
  return withDemo(() => apiJson<ChaosResult>("/api/chaos/run", { method: "POST" }), mockChaos);
}
