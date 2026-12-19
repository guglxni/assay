"use client";

import useSWR from "swr";
import { apiJson } from "@/lib/api";
import type { AuditExport, SignedRecord } from "@/lib/types";

export function recordPath(id: string) {
  return `/api/records/${encodeURIComponent(id)}`;
}

export function useLiveRecord(id: string | null | undefined) {
  return useSWR(id ? recordPath(id) : null, (path) => apiJson<SignedRecord>(path), { shouldRetryOnError: false });
}

export function useLiveAudit(id: string, ready: boolean, recordId?: string | null, eventId?: string) {
  const path = `/api/audit/${encodeURIComponent(id)}/export`;
  return useSWR(ready ? ["live", path, recordId, eventId] : null, () => apiJson<AuditExport>(path), {
    shouldRetryOnError: false,
  });
}
