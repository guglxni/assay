"use client";

import { ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { VerificationBadge } from "@/components/record-panel";
import { DemoBadge, ErrorAlert, LoadingIcon, PageTitle } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { DataResult } from "@/lib/api";
import { useHealth, verifyRecord } from "@/lib/data";
import type { RecordVerification } from "@/lib/types";

export default function VerifyPage() {
  const health = useHealth();
  const [record, setRecord] = useState("");
  const [signature, setSignature] = useState("");
  const [working, setWorking] = useState(false);
  const [invalidJson, setInvalidJson] = useState(false);
  const [result, setResult] = useState<DataResult<RecordVerification> | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (working) return;
    setError(null);
    setResult(null);
    try {
      const parsed = JSON.parse(record);
      if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") throw new Error("Expected a record object");
    } catch {
      setInvalidJson(true);
      document.getElementById("verify-json")?.focus();
      return;
    }
    setInvalidJson(false);
    setWorking(true);
    try {
      setResult(await verifyRecord(record, signature.trim()));
    } catch (failure) {
      setError(failure);
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageTitle title="Verify a record" detail="Check the signature on a canonical Assay decision record." demo={health.data?.demo} />
      <Card>
        <CardHeader><CardTitle>Record and signature</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={verify} className="flex flex-col gap-4" aria-busy={working}>
            <FieldGroup className="gap-4">
              <Field data-invalid={invalidJson}>
                <FieldLabel htmlFor="verify-json">Record JSON</FieldLabel>
                <Textarea required id="verify-json" className="min-h-48 bg-card font-mono" value={record} onChange={(event) => { setRecord(event.target.value); setResult(null); setInvalidJson(false); }}
                  spellCheck={false} autoComplete="off" disabled={working} aria-invalid={invalidJson} aria-describedby="verify-json-help" />
                <FieldDescription id="verify-json-help">{invalidJson ? "Paste a valid JSON object." : "Paste the canonical JSON exactly as shown in the Record tab."}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="verify-signature">Signature (base64)</FieldLabel>
                <Textarea required id="verify-signature" className="bg-card font-mono" value={signature} onChange={(event) => { setSignature(event.target.value); setResult(null); }}
                  spellCheck={false} autoComplete="off" disabled={working} />
              </Field>
            </FieldGroup>
            {error != null && <ErrorAlert error={error} title="Could not verify the record" />}
            <Button type="submit" size="lg" className="w-fit" disabled={working || !record.trim() || !signature.trim()}>
              {working ? <LoadingIcon /> : <ShieldCheck aria-hidden="true" />}{working ? "Verifying" : "Verify signature"}
            </Button>
          </form>
        </CardContent>
      </Card>
      {result && <Card>
        <CardContent role="status" className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2"><VerificationBadge valid={result.data.valid} validLabel="Valid signature" invalidLabel="Invalid signature" />{result.demo && <DemoBadge />}</div>
          <p className="break-all font-mono text-xs text-muted-foreground">SHA-256 {result.data.sha256}</p>
          {result.demo && <p className="text-xs text-muted-foreground">Demo verification uses the public key for the built-in sample records.</p>}
        </CardContent>
      </Card>}
    </div>
  );
}
