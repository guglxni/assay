"use client";

import { useState } from "react";
import Link from "next/link";
import { useLiveAudit, useLiveRecord } from "@/app/s/live-run";
import { postJson } from "@/lib/api";
import { CircleCheck, CircleX, Download, ShieldCheck } from "lucide-react";
import { EmptyPanel, ErrorAlert, LoadingIcon, LoadingPanel } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AuditExport, RecordVerification, SignedRecord } from "@/lib/types";

export function VerificationBadge({ valid, validLabel = "Verified", invalidLabel = "Invalid" }: {
  valid: boolean; validLabel?: string; invalidLabel?: string;
}) {
  const Icon = valid ? CircleCheck : CircleX;
  return <span className="assay-state" data-fact-state={valid ? "verified" : "differs"}>
    <Icon aria-hidden="true" />{valid ? validLabel : invalidLabel}
  </span>;
}

export function RecordToken({ value }: { value: string }) {
  return <code className="assay-record-token font-mono text-xs">
    {value.match(/.{1,8}/g)?.map((part, index) => <span key={index}>{part}</span>)}
  </code>;
}

export function RecordPanel({ id, recordId, watchEventId, ended }: {
  id: string; recordId: string | null | undefined; watchEventId?: string; ended: boolean;
}) {
  const record = useLiveRecord(recordId);
  const audit = useLiveAudit(id, Boolean(recordId) || ended, recordId, watchEventId);

  return (
    <div className="flex flex-col gap-4">
      {recordId ? <>
        {record.error && <ErrorAlert error={record.error} title="Could not load the signed record" retry={() => void record.mutate()} />}
        {record.data ? <SignedRecordCard key={record.data.sha256} record={record.data} /> : !record.error && <LoadingPanel label="Loading signed record" />}
      </> : <div className="surface"><EmptyPanel title="No signed record available" detail={ended ? "This run has no signed record." : "The record appears here after issuance."} /></div>}
      {audit.error && <ErrorAlert error={audit.error} title="Could not load the audit chain" retry={() => void audit.mutate()} />}
      {audit.data && <AuditCard id={id} audit={audit.data} />}
      {audit.isLoading && <LoadingPanel label="Loading audit chain" />}
      {!recordId && !ended && <p className="text-sm text-muted-foreground">The audit export is available after the run ends.</p>}
    </div>
  );
}

function SignedRecordCard({ record }: { record: SignedRecord }) {
  const [result, setResult] = useState<RecordVerification | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [working, setWorking] = useState(false);

  async function verify() {
    setWorking(true);
    setResult(null);
    setError(null);
    try {
      setResult(await postJson<RecordVerification>("/api/records/verify", {
        record_json: record.record_json, signature_b64: record.signature_b64,
      }));
    } catch (failure) {
      setError(failure);
    } finally {
      setWorking(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0"><CardTitle>Signed decision record</CardTitle><p className="mt-1 break-all font-mono text-xs text-muted-foreground">{record.record_id}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="lg" variant="outline" onClick={() => void verify()} disabled={working}>{working ? <LoadingIcon /> : <ShieldCheck aria-hidden="true" />}{working ? "Verifying" : "Verify signature"}</Button>
          <Link className="text-link inline-flex min-h-10 items-center px-2 text-sm" href="/verify">Open record verifier</Link>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error != null && <ErrorAlert error={error} title="Could not verify the signature" />}
        {result && <div className="flex flex-wrap items-center gap-2.5" role="status"><VerificationBadge valid={result.valid} />
          <RecordToken value={result.sha256} /></div>}
        <dl className="grid gap-3 sm:grid-cols-2">
          <RecordValue label="SHA-256" value={record.sha256} />
          <RecordValue label={`${record.algorithm} signature (base64)`} value={record.signature_b64} />
          <RecordValue label="Public key (base64)" value={record.public_key_b64} />
        </dl>
        <details className="rounded-lg border bg-background p-3 text-sm">
          <summary className="w-fit cursor-pointer text-link">Canonical JSON</summary>
          <pre className="mt-3 max-h-96 overflow-auto font-mono text-xs" tabIndex={0}>{record.record_json}</pre>
        </details>
      </CardContent>
    </Card>
  );
}

function RecordValue({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 rounded-md border p-2.5"><dt className="meta-label">{label}</dt><dd className="mt-1"><RecordToken value={value} /></dd></div>;
}

function AuditCard({ id, audit }: { id: string; audit: AuditExport }) {
  const verified = audit.verified && audit.chain_verify.valid;

  function download() {
    const blob = new Blob([JSON.stringify(audit, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `assay-audit-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <Card>
    <CardHeader className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <CardTitle>Audit chain</CardTitle>
        <span className="text-sm text-muted-foreground">{audit.chain.length} {audit.chain.length === 1 ? "entry" : "entries"}</span>
        <VerificationBadge valid={verified} invalidLabel="Failed" />
      </div>
      <Button size="lg" variant="outline" onClick={download}><Download aria-hidden="true" />Download audit JSON</Button>
    </CardHeader>
  </Card>;
}
