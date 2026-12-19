"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorAlert, IllustrativeRate } from "@/components/shared";
import { usePriorQuotes } from "@/lib/data";
import { money, outcomeLabels, submissionPath } from "@/lib/format";

export function RevisionHistory({ id, revision, recordId, demo }: {
  id: string; revision: number; recordId: string | null | undefined; demo: boolean;
}) {
  const history = usePriorQuotes(id, revision, recordId, demo);
  if (!revision) return null;

  return (
    <Card>
      <CardHeader><CardTitle>Quote history</CardTitle></CardHeader>
      <CardContent>
        {history.error && <ErrorAlert error={history.error} title="Could not load earlier revisions" retry={() => void history.mutate()} />}
        {history.isLoading && !history.data && <p role="status" className="text-sm text-muted-foreground">Loading earlier revisions</p>}
        {history.data && <ul className="divide-y">
          {history.data.map((quote) => <li key={quote.quote_id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <span>Revision {quote.revision}</span><Badge variant="outline">Superseded</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <span className="break-all font-mono text-xs">{quote.quote_id}</span><span>{outcomeLabels[quote.outcome]}</span>
                {quote.premium_inr == null ? <span>Premium unavailable</span> : <><span className="tabular-nums">{money(quote.premium_inr)}</span><IllustrativeRate /></>}
              </div>
            </div>
            {quote.letter && <Button variant="outline" asChild className="min-h-10">
              <Link href={`${submissionPath(id)}/letter?revision=${quote.revision}`}>View revision {quote.revision} letter</Link>
            </Button>}
          </li>)}
        </ul>}
        {history.data?.length === 0 && <p className="text-sm text-muted-foreground">No superseded quotes available.</p>}
      </CardContent>
    </Card>
  );
}
