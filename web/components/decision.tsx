"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, CircleCheck, CircleX, Copy, FileText, MessageSquare, ShieldAlert } from "lucide-react";
import { cn } from "cn";
import { FactStateBadge, RuleChip } from "@/components/evidence";
import { EmptyPanel, IllustrativeRate } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FactLink, type OpenFact } from "@/components/worksheet-table";
import { copyText, display, label, money, outcomeLabels, shortFact, sourceLine, submissionPath } from "@/lib/format";
import type { Decision, Fact, Outcome, Question, Submission } from "@/lib/types";

const styles = {
  quote: { background: "bg-emerald-600", icon: CircleCheck },
  refer: { background: "bg-amber-500", icon: ShieldAlert },
  decline: { background: "bg-rose-600", icon: CircleX },
};

export function DecisionBanner({ outcome, worksheet, letter, id }: { outcome: Outcome; worksheet: Submission["worksheet"]; letter: boolean; id: string }) {
  const { background, icon: Icon } = styles[outcome];
  return (
    <section aria-label="Underwriting decision" className={cn("flex flex-wrap items-center justify-between gap-4 rounded-xl p-5 text-white sm:p-6", background)}>
      <div className="flex items-center gap-4">
        <span className={cn("grid size-12 shrink-0 place-items-center rounded-lg border border-white/50", outcome === "refer" && "bg-amber-950")}><Icon className="size-6" aria-hidden="true" /></span>
        <div>
          <h2 className={cn("text-4xl font-semibold tracking-tight", outcome === "refer" && "text-amber-950")}>{outcomeLabels[outcome]}</h2>
          {worksheet?.premium_inr != null && <div className={cn("mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold", outcome !== "refer" && "rounded-sm bg-black/25 px-1.5 py-0.5", outcome === "refer" && "text-amber-950")}>
            {money(worksheet.premium_inr)} <IllustrativeRate />
          </div>}
        </div>
      </div>
      {letter && <Button asChild variant="outline" size="lg" className="bg-card text-primary">
        <Link href={`${submissionPath(id)}/letter`}><FileText aria-hidden="true" />View quote letter<ArrowUpRight aria-hidden="true" /></Link>
      </Button>}
    </section>
  );
}

export function QuestionCard({ question, fact, draft, openFact }: { question: Question; fact?: Fact; draft?: string | null; openFact: OpenFact }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const delta = question.delta_premium_inr;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><MessageSquare className="size-4 text-primary" aria-hidden="true" />The one question</CardTitle>
        <CardDescription>Ask the broker to confirm {label(question.field).toLowerCase()}.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm font-medium">{copyText(question.text)}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {question.state === "missing" || question.state === "contradictory"
            ? <Badge variant="outline">{label(question.state)}</Badge> : <FactStateBadge state={question.state} />}
          {fact ? <FactLink id={fact.fact_id} openFact={openFact} /> : question.fact_id && <span className="font-mono text-xs">{shortFact(question.fact_id)}</span>}
          <span className="text-muted-foreground">{sourceLine(fact?.source, fact?.fetched_at)}</span>
        </div>
        <dl className="grid gap-3 rounded-lg border bg-background p-3 sm:grid-cols-3">
          <div><dt className="meta-label">Claimed</dt><dd className="mt-1 break-words text-sm font-medium">{display(question.claimed)}</dd></div>
          <div><dt className="meta-label">Observed</dt><dd className="mt-1 break-words text-sm font-medium">{display(question.observed)}</dd></div>
          <div><dt className="meta-label">Expected premium change</dt><dd className="mt-1 flex flex-wrap items-center gap-2 text-sm font-medium">{delta == null ? "Unavailable" : <>
            {delta > 0 ? "+" : delta < 0 ? "−" : ""}{money(Math.abs(delta))}<IllustrativeRate />
          </>}</dd></div>
        </dl>
        {draft && <section className="overflow-hidden rounded-lg border">
          <div className="flex items-center justify-between gap-2 border-b bg-background px-3 py-2">
            <h3 className="text-sm font-semibold">Broker email draft</h3>
            <Button variant="outline" size="sm" className="min-h-10 bg-card" onClick={async () => {
              try { await navigator.clipboard.writeText(copyText(draft)); setCopyState("copied"); }
              catch { setCopyState("error"); }
            }}>
              {copyState === "copied" ? <><Check aria-hidden="true" />Copied</> : <><Copy aria-hidden="true" />Copy</>}
            </Button>
          </div>
          {copyState === "copied" && <span className="sr-only" role="status">Broker email copied</span>}
          {copyState === "error" && <p className="px-3 pt-2 text-sm text-destructive" role="alert">Clipboard unavailable. Select the draft to copy it.</p>}
          <pre className="p-3 font-sans text-sm leading-relaxed">{copyText(draft)}</pre>
        </section>}
      </CardContent>
    </Card>
  );
}

export function DecisionPanel({ decision, facts, draft, openFact }: {
  decision: Decision | null; facts: Fact[]; draft?: string | null; openFact: OpenFact;
}) {
  if (!decision) return <div className="surface"><EmptyPanel title="Decision pending" detail="The decision appears here when the guidelines have been evaluated." /></div>;
  const factIds = new Set(facts.map(({ fact_id }) => shortFact(fact_id)));
  const questionFact = decision.question?.fact_id;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader><CardTitle>Decision reasons</CardTitle></CardHeader>
        <CardContent>
          {decision.rules_fired?.length ? <ul className="flex flex-col divide-y">
            {decision.rules_fired.map((rule, i) => <li key={`${rule.rule_id}-${i}`} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2"><RuleChip rule={rule} /><p className="text-sm font-medium">{copyText(rule.text)}</p></div>
              {rule.detail != null && <p className="text-sm text-muted-foreground">{display(rule.detail)}</p>}
              {!!rule.facts?.length && <ul className="flex flex-col gap-1">
                {rule.facts.map((fact) => <li key={fact.fact_id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  {factIds.has(shortFact(fact.fact_id)) ? <FactLink id={fact.fact_id} openFact={openFact} /> : <span className="font-mono text-xs">{shortFact(fact.fact_id)}</span>}
                  <span>{label(fact.field)}</span><FactStateBadge state={fact.state} />
                  <span className="text-xs text-muted-foreground">{sourceLine(fact.source, fact.fetched_at)}</span>
                </li>)}
              </ul>}
            </li>)}
          </ul> : <p className="text-sm text-muted-foreground">No rule details were recorded.</p>}
        </CardContent>
      </Card>
      {decision.outcome === "refer" && decision.question && <QuestionCard question={decision.question}
        fact={questionFact ? facts.find(({ fact_id }) => shortFact(fact_id) === shortFact(questionFact)) : undefined} draft={draft} openFact={openFact} />}
    </div>
  );
}
