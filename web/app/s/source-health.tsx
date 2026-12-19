"use client";

import { useSystemHealth, remainingCredits } from "@/app/dashboard/system-health";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { errorMessage, safeMessage } from "@/lib/api";
import { dateTime, number, sourceName } from "@/lib/format";
import type { Source, Submission } from "@/lib/types";

const sources: Source[] = ["crustdata", "crustdata_web", "searxng", "company_site", "gleif"];

export function SourceHealth({ run, errors }: { run: Submission; errors: { id: string; message: string }[] }) {
  const health = useSystemHealth();
  const verification = run.steps.find((step) => step.name === "verify");
  const summary = typeof verification?.summary === "string" ? safeMessage(verification.summary) : null;
  const observations = run.facts.flatMap((fact) => fact.observations ?? []);
  const traces = run.facts.flatMap((fact) => fact.trace ?? []);
  const traceCredits = traces.flatMap(({ credits }) => typeof credits === "number" ? [credits] : []);
  const balance = remainingCredits(health.data);

  return (
    <Card>
      <CardHeader><CardTitle>Sources and credits</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {summary && <p>{summary}</p>}
        <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <div><dt className="font-medium">Crustdata credits reported in claim traces</dt><dd className="text-muted-foreground">
            {traceCredits.length ? number(traceCredits.reduce((total, credits) => total + credits, 0)) : "Not reported for this run"}
          </dd></div>
          <div><dt className="font-medium">Crustdata credits logged across all runs</dt><dd className="text-muted-foreground">
            {run.credits_used_total == null ? "Not reported" : number(run.credits_used_total)}
          </dd></div>
          <div><dt className="font-medium">Crustdata service</dt><dd className="wrap-anywhere text-muted-foreground">
            {health.error ? errorMessage(health.error) : health.data?.crustdata === "ok" ? "Available" : health.data?.crustdata ? safeMessage(health.data.crustdata) : health.isLoading ? "Checking" : "Status not reported"}
          </dd></div>
          <div><dt className="font-medium">Crustdata account balance</dt><dd className="text-muted-foreground">
            {health.error ? "Unavailable" : balance != null ? `${number(balance)} credits left` : health.isLoading ? "Checking" : "Not reported"}
          </dd></div>
        </dl>
        <div aria-live="polite" className="empty:mt-0 text-destructive">
          {!!errors.length && <>
            <h3 className="font-medium">Source errors</h3>
            <ul className="list-inside list-disc wrap-anywhere">{errors.map(({ id, message }) => <li key={id}>{message}</li>)}</ul>
          </>}
        </div>
        <details className="border-t pt-3">
          <summary className="text-link w-fit cursor-pointer">Source activity for this run</summary>
          <dl className="mt-2 divide-y">
            {sources.map((source) => {
              const seen = observations.filter((observation) => observation.source === source);
              const newest = seen.map(({ fetched_at }) => fetched_at ?? "").sort().at(-1);
              const fetched = dateTime(newest);
              return <div key={source} className="flex flex-wrap gap-x-3 gap-y-0.5 py-2">
                <dt className="font-medium">{sourceName(source)}</dt>
                <dd className="text-muted-foreground">{seen.length ? `${seen.length} ${seen.length === 1 ? "observation" : "observations"} · ${fetched ? `Last fetched ${fetched} IST` : "Fetch time not reported"}` : "No observations recorded"}</dd>
              </div>;
            })}
          </dl>
          {traces.some(({ error }) => error) && <ul className="mt-2 list-inside list-disc wrap-anywhere text-destructive">
            {Array.from(new Set(traces.filter(({ error }) => error).map(({ tool, error }) => `${sourceName(tool)}: ${safeMessage(error!)}`))).map((error) => <li key={error}>{error}</li>)}
          </ul>}
        </details>
      </CardContent>
    </Card>
  );
}
