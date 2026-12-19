"use client";

import useSWR from "swr";
import { apiJson, apiPath, withDemo, ApiError, postJson } from "@/lib/api";
import {
  mockAudit, mockChaos, mockCreate, mockHealth, mockList, mockRecord, mockSubmission, mockVerify,
} from "@/lib/mock";
import type {
  AuditExport, ChaosResult, CreateSubmission, Health, RecordVerification, SignedRecord, Submission, SubmissionSummary,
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
      applicant_name: row.applicant_name ?? null,
      files: row.files ?? [], steps: row.steps ?? [], claims: row.claims ?? [], facts: row.facts ?? [],
      terms: row.terms ?? [], contradictions: row.contradictions ?? [], missing: row.missing ?? [],
      security_notes: row.security_notes ?? [], llm_calls: row.llm_calls ?? [],
      company: row.company ?? null, score: row.score ?? null, worksheet: row.worksheet ?? null,
      decision: row.decision ?? null, artifacts: row.artifacts ?? null, credits_used_total: row.credits_used_total ?? null,
    };
    return { data, demo: false };
  }, {
    shouldRetryOnError: false,
    refreshInterval: (result) => result && !result.demo && ["running", "received"].includes(result.data.status) ? 5000 : 0,
  });
}

export function submit(form: FormData) {
  return withDemo(() => apiJson<CreateSubmission>(listKey, { method: "POST", body: form }), () => mockCreate(form));
}

export function resumeSubmission(id: string) {
  return apiJson<{ submission_id: string; status: Submission["status"] }>(`${apiPath(id)}/resume`, { method: "POST" });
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
