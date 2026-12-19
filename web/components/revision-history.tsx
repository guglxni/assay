"use client";

import useSWR from "swr";
import { recordPath, useLiveAudit } from "@/app/s/live-run";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorAlert, IllustrativeRate } from "@/components/shared";
import { apiJson } from "@/lib/api";
import { copyText, dateTime, display, label, money, outcomeLabels } from "@/lib/format";
import type { BrokerAnswerClaim, Outcome } from "@/lib/types";

type HistoricalDecision = {
  revision?: number;
  quote_id: string;
  decision: { outcome: Outcome };
  worksheet: { premium_inr: number | null } | null;
  issued_at?: string;
};

export function RevisionHistory({ id, revision, recordId, answers }: {
  id: string; revision: number | null; recordId: string | null | undefined; answers: BrokerAnswerClaim[];
}) {
  const hasHistory = revision != null && revision > 0;
  const audit = useLiveAudit(id, hasHistory, recordId);
  const history = useSWR(audit.data && recordId ? ["revision-history", recordId] : null, async () => {
    const recordIds = audit.data!.chain.flatMap((entry) => {
      if (entry.kind !== "record" || !entry.payload_json) return [];
      const { record_id } = JSON.parse(entry.payload_json) as { record_id?: string };
      return record_id ? [record_id] : [];
    });
    const current = recordIds.indexOf(recordId!);
    if (current < 0) throw new Error("The current revision could not be found in the audit chain.");
    return Promise.all(recordIds.slice(0, current).reverse().map(async (priorId) => {
      const { record } = await apiJson<{ record: HistoricalDecision }>(recordPath(priorId));
      return { ...record, id: priorId };
    }));
  }, { shouldRetryOnError: false });
  const error = audit.error ?? history.error;

  return (
    <Card>
      <CardHeader><CardTitle>Revision history</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{revision == null ? "No issued revision recorded." : `Current issued revision ${revision}`}</p>
        {error && <ErrorAlert error={error} title="Could not load earlier revisions" retry={() => void (audit.error ? audit.mutate() : history.mutate())} />}
        {!error && (audit.isLoading || history.isLoading) && <p role="status" className="text-sm text-muted-foreground">Loading earlier revisions</p>}
        {history.data && <ul className="divide-y">
          {history.data.map((record) => {
            const at = dateTime(record.issued_at);
            const premium = record.worksheet?.premium_inr;
            return <li key={record.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
              <p className="text-sm font-medium">{record.revision == null ? "Revision number not recorded" : `Revision ${record.revision}`} <span className="text-muted-foreground">· Superseded</span></p>
              <p className="text-sm text-muted-foreground">{outcomeLabels[record.decision.outcome]} · {at ? `Issued ${at} IST` : "Issue time not reported"}</p>
              <p className="wrap-anywhere font-mono text-xs text-muted-foreground">{record.quote_id}</p>
              {premium == null ? <p className="text-sm text-muted-foreground">Worksheet premium not recorded.</p>
                : <p className="flex flex-wrap items-center gap-2 text-sm">Worksheet premium {money(premium)} <IllustrativeRate /></p>}
            </li>;
          })}
        </ul>}
        {revision != null && (!hasHistory || history.data?.length === 0) && <p className="text-sm text-muted-foreground">No superseded revisions recorded.</p>}
        {!!answers.length && <div className="border-t pt-3">
          <h3 className="text-sm font-semibold">Recorded broker answers</h3>
          <ul className="divide-y">
            {answers.map(({ claim_id, field, claimed, provenance }) => {
              const at = dateTime(provenance.answered_at);
              return <li key={claim_id} className="space-y-1 py-2 text-sm">
                <p className="wrap-anywhere font-medium">{label(field)} · {display(claimed)}</p>
                <p className="text-xs text-muted-foreground">Broker answer · {at ? `${at} IST` : "Time not reported"} · Revision {provenance.revision}</p>
                {provenance.note && <p className="wrap-anywhere text-muted-foreground">{copyText(provenance.note)}</p>}
              </li>;
            })}
          </ul>
        </div>}
      </CardContent>
    </Card>
  );
}
