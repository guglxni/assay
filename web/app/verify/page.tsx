"use client";

import { ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { RecordToken, VerificationBadge } from "@/components/record-panel";
import { DemoBadge, ErrorAlert, LoadingIcon } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { DataResult } from "@/lib/api";
import { useHealth, verifyRecord } from "@/lib/data";
import type { RecordVerification } from "@/lib/types";
import "../s/workspace.css";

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
    <div className="assay-work assay-tool assay-verify">
      <header className="assay-tool-header">
        <div>
          <div className="flex flex-wrap items-center gap-3"><h1>Verify a record</h1>{health.data?.demo && <DemoBadge />}</div>
          <p>Check the Ed25519 signature on a signed decision record.</p>
        </div>
      </header>
      <form onSubmit={verify} className="assay-panel assay-tool-form" aria-busy={working}>
        <FieldGroup className="gap-5">
          <Field data-invalid={invalidJson}>
            <FieldLabel htmlFor="verify-json">Canonical JSON</FieldLabel>
            <Textarea required id="verify-json" className="min-h-52 font-mono" value={record}
              onChange={(event) => { setRecord(event.target.value); setResult(null); setInvalidJson(false); setError(null); }}
              spellCheck={false} autoComplete="off" disabled={working} aria-invalid={invalidJson} aria-describedby="verify-json-help" />
            <FieldDescription id="verify-json-help">{invalidJson ? "Paste a valid JSON object." : "Copy the JSON exactly as it appears in the signed decision record."}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="verify-signature">Signature (base64)</FieldLabel>
            <Textarea required id="verify-signature" className="font-mono" value={signature}
              onChange={(event) => { setSignature(event.target.value); setResult(null); setError(null); }}
              spellCheck={false} autoComplete="off" disabled={working} />
          </Field>
        </FieldGroup>
        {error != null && <ErrorAlert error={error} title="Could not verify the record" />}
        <Button type="submit" size="lg" className="w-fit" disabled={working || !record.trim() || !signature.trim()}>
          {working ? <LoadingIcon /> : <ShieldCheck aria-hidden="true" />}{working ? "Verifying" : "Verify signature"}
        </Button>
        <div aria-live="polite">
          {result && <div className="assay-verify-result">
            <div className="flex flex-wrap items-center gap-2">
              <VerificationBadge valid={result.data.valid} validLabel="Valid signature" invalidLabel="Invalid signature" />{result.demo && <DemoBadge />}
            </div>
            <dl><dt className="meta-label">SHA-256</dt><dd><RecordToken value={result.data.sha256} /></dd></dl>
            {result.demo && <p className="text-sm">Check used the built-in sample public key.</p>}
          </div>}
        </div>
      </form>
    </div>
  );
}
