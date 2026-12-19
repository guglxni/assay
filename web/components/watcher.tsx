"use client";

import { useId, useState, type FormEvent } from "react";
import { Radio } from "lucide-react";
import { FactStateBadge } from "@/components/evidence";
import { ErrorAlert, IllustrativeRate } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { apiPath, postJson } from "@/lib/api";
import { copyText, dateTime, display, label, money, shortFact, sourceLine } from "@/lib/format";
import type { WatchEvent, WatchResult, WatchSuggestion } from "@/lib/types";

function percent(delta: number) {
  return new Intl.NumberFormat("en-IN", { signDisplay: "exceptZero", maximumFractionDigits: 2 }).format(delta) + "%";
}

function Suggestion({ suggestion }: { suggestion: WatchSuggestion }) {
  const { fact } = suggestion;
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-background p-3">
      <div>
        <h3 className="text-sm font-semibold">{label(fact.field)} · {shortFact(fact.fact_id)}</h3>
        <p className="text-xs text-muted-foreground">{sourceLine(fact.source, fact.fetched_at)}{fact.fetched_at && " IST"}</p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div><dt className="meta-label">Issued fact state</dt><dd className="mt-1"><FactStateBadge state={suggestion.old_state} /></dd></div>
        <div><dt className="meta-label">Simulated fact state</dt><dd className="mt-1"><FactStateBadge state={suggestion.new_state} /></dd></div>
        <div><dt className="meta-label">Premium change</dt><dd className="mt-1 text-sm font-medium tabular-nums">{percent(suggestion.delta_pct)}</dd></div>
      </dl>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div><dt className="meta-label">Issued annual premium</dt><dd className="mt-1 flex flex-wrap items-center gap-2 text-sm tabular-nums">{money(suggestion.old_premium)} <IllustrativeRate /></dd></div>
        <div><dt className="meta-label">Estimated annual premium</dt><dd className="mt-1 flex flex-wrap items-center gap-2 text-sm tabular-nums">{money(suggestion.new_premium)} <IllustrativeRate /></dd></div>
      </dl>
      <p className="border-t pt-3 text-sm">{copyText(suggestion.suggestion_text)}</p>
    </div>
  );
}

function EventSummary({ event, showStates = true }: { event: WatchEvent; showStates?: boolean }) {
  const { observation } = event;
  const at = dateTime(observation.fetched_at);
  return <>
    <p className="text-sm font-medium">{label(event.field)} · {shortFact(event.fact_id)} · {display(observation.value)} · Revision {event.revision}</p>
    <p className="text-xs text-muted-foreground">
      Watcher test{at ? `, fetched ${at} IST` : ", fetch time not reported"}{observation.support_quote && ` · ${copyText(observation.support_quote)}`}
    </p>
    {showStates && <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <FactStateBadge state={event.old_state} /><span>to</span><FactStateBadge state={event.new_state} />
    </div>}
  </>;
}

export function WatcherPanel({ id, canDeliver, events, refresh }: {
  id: string; canDeliver: boolean; events: WatchEvent[]; refresh: () => Promise<unknown>;
}) {
  const formId = useId();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [response, setResponse] = useState<WatchResult | null>(null);
  const latestEvent = events.at(-1);
  const awaitingEvent = response && !events.some((event) => event.watch_event_id === response.watch_event_id);
  const latest = awaitingEvent ? response : latestEvent;
  const earlier = awaitingEvent ? [...events].reverse() : events.slice(0, -1).reverse();

  async function simulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !canDeliver) return;
    const form = new FormData(event.currentTarget);
    const count = String(form.get("headcount") ?? "").trim();
    const sourceNote = String(form.get("source_note") ?? "").trim();
    if (!/^\d+$/.test(count) || !Number.isSafeInteger(Number(count)) || Number(count) < 1 || !sourceNote) {
      setError("Enter a positive whole number and a source note.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      setResponse(await postJson<WatchResult>(`${apiPath(id)}/watch/test`, { field: "headcount", new_value: Number(count), source_note: sourceNote }));
    } catch (failure) {
      setError(failure);
      return;
    } finally {
      setSubmitting(false);
    }
    void refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Radio className="size-4 text-primary" aria-hidden="true" />Watcher test delivery</CardTitle>
        <CardDescription>Preview how a headcount change affects the illustrative premium.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canDeliver ? <form onSubmit={simulate} aria-busy={submitting} className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field className="gap-1.5">
              <FieldLabel htmlFor={`${formId}-headcount`}>Simulated headcount</FieldLabel>
              <Input id={`${formId}-headcount`} name="headcount" required inputMode="numeric"
                maxLength={16} autoComplete="off" disabled={submitting} className="min-h-10" />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor={`${formId}-source`}>Source note</FieldLabel>
              <Input id={`${formId}-source`} name="source_note" required
                maxLength={1000} autoComplete="off" disabled={submitting} className="min-h-10" />
            </Field>
          </div>
          {error != null && <ErrorAlert error={error} title="Could not simulate the headcount change" />}
          <Button type="submit" variant="outline" size="lg" disabled={submitting} className="min-h-10 self-start whitespace-normal text-left">
            {submitting ? "Simulating change" : "Simulate a headcount change"}
          </Button>
        </form> : <p className="text-sm text-muted-foreground">A priced quote with one headcount fact is required to simulate a change.</p>}
        <div aria-live="polite" className="flex flex-col gap-3">
          {latest ? <>
            {!awaitingEvent && latestEvent && <div className="space-y-1"><EventSummary event={latestEvent} showStates={!latest.suggestion} /></div>}
            {latest.suggestion ? <Suggestion suggestion={latest.suggestion} />
              : <p className="text-sm text-muted-foreground">No suggestion. The illustrative premium change is 5% or less.</p>}
          </> : <p className="text-sm text-muted-foreground">No test deliveries yet.</p>}
        </div>
        {earlier.length > 0 && <section className="border-t pt-3">
          <h3 className="text-sm font-semibold">Earlier watch events</h3>
          <ul className="divide-y">
            {earlier.map((event) => <li key={event.watch_event_id} className="flex flex-col gap-1 py-2.5 last:pb-0">
              <EventSummary event={event} />
              <p className="text-xs text-muted-foreground">{event.suggestion ? `${percent(event.suggestion.delta_pct)} illustrative premium change` : "No suggestion"}</p>
            </li>)}
          </ul>
        </section>}
      </CardContent>
    </Card>
  );
}
