"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, CircleCheck, CircleX, Copy, FileText, MessageSquare, ShieldAlert } from "lucide-react";
import NumberFlow from "@number-flow/react";
import { useReducedMotion } from "motion/react";
import { FactStateBadge, RuleChip } from "@/components/evidence";
import { EmptyPanel, IllustrativeRate } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FactLink, type OpenFact } from "@/components/worksheet-table";
import { copyText, display, label, money, outcomeLabels, statusLabels, safeLink, shortFact, sourceLine, submissionPath } from "@/lib/format";
import type { Decision, DecisionRule, Fact, Question, Submission } from "@/lib/types";

const icons = { quote: CircleCheck, refer: ShieldAlert, decline: CircleX };
const premiumFormat = { maximumFractionDigits: 4 };

export function DecisionBanner({ run, inProgress }: { run: Submission; inProgress: boolean }) {
  const reduceMotion = useReducedMotion();
  const outcome = inProgress ? null : run.decision?.outcome;
  const Icon = outcome ? icons[outcome] : null;
  const currentPremium = run.worksheet?.premium_inr ?? null;
  const [lastPremium, setLastPremium] = useState(currentPremium);
  if (!inProgress && lastPremium !== currentPremium) setLastPremium(currentPremium);
  const premium = inProgress ? lastPremium : currentPremium;
  const letter = !inProgress && run.artifacts?.quote_letter_md;

  return (
    <header className="assay-run-header">
      <div className="assay-run-applicant">
        <h1>{run.applicant_name ? copyText(run.applicant_name) : "Underwriting run"}</h1>
        <div className="assay-run-outcome">
          <span data-outcome={outcome ?? undefined}>
            {Icon && <Icon aria-hidden="true" size={16} />}
            {outcome ? outcomeLabels[outcome] : inProgress ? "Underwriting in progress" : statusLabels[run.status]}
          </span>
          {letter && <Link href={`${submissionPath(run.submission_id)}/letter`} className="text-link">
            <FileText aria-hidden="true" size={15} />Quote letter<ArrowUpRight aria-hidden="true" size={13} />
          </Link>}
        </div>
      </div>
      <div className="assay-run-premium">
        <span>{inProgress && premium != null ? "Previous illustrative premium" : "Illustrative premium"}</span>
        {premium == null ? <p>{inProgress ? "Pending" : "Unavailable"}</p> : (
          <p>
            <span className="sr-only" aria-live="polite">{money(premium)}</span>
            <span aria-hidden="true">Rs <NumberFlow value={premium} locales="en-IN" format={premiumFormat}
              animated={!reduceMotion} transformTiming={{ duration: 750, easing: "cubic-bezier(.16,1,.3,1)" }}
              spinTiming={{ duration: 750, easing: "cubic-bezier(.16,1,.3,1)" }} /></span>
          </p>
        )}
      </div>
    </header>
  );
}

export function QuestionCard({ question, fact, draft, openFact }: { question: Question; fact?: Fact; draft?: string | null; openFact: OpenFact }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const delta = question.delta_premium_inr;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><MessageSquare className="size-4 text-primary" aria-hidden="true" />Broker question</CardTitle>
        <CardDescription>Draft for the broker</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm font-medium">{copyText(question.text)}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {question.state === "missing" || question.state === "contradictory"
            ? <Badge variant="outline">{label(question.state)}</Badge> : <FactStateBadge state={question.state} />}
          {fact ? <FactLink id={fact.fact_id} openFact={openFact} /> : question.fact_id && <span className="font-mono text-xs">{shortFact(question.fact_id)}</span>}
          <span className="text-muted-foreground">{sourceLine(fact?.source, fact?.fetched_at)}{fact?.fetched_at && " IST"}</span>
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
        {!draft && <p className="text-sm text-muted-foreground">No broker email draft is available.</p>}
      </CardContent>
    </Card>
  );
}

type ScreeningRule = DecisionRule & {
  evidence?: { matched_name?: string; query?: string; entity_id?: string; dataset?: string; score?: number; url?: string }[];
};

export function DecisionPanel({ decision, facts, openFact }: {
  decision: Decision | null; facts: Fact[]; openFact: OpenFact;
}) {
  if (!decision) return <div className="surface"><EmptyPanel title="Decision pending" detail="The decision appears here when the guidelines have been evaluated." /></div>;
  const factIds = new Set(facts.map(({ fact_id }) => shortFact(fact_id)));
  const rules = decision.rules_fired as ScreeningRule[] | undefined;
  const screened = rules?.find(({ rule_id }) => rule_id === "N-SANC-01");
  const match = rules?.find(({ rule_id }) => rule_id === "R-SANC-01");

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader><CardTitle>Decision reasons</CardTitle></CardHeader>
        <CardContent>
          <div className="mb-3 rounded-md border bg-background p-3 text-sm">
            <h3 className="font-semibold">Sanctions screening</h3>
            <p className="mt-1 text-muted-foreground">{match ? "Possible match. A person must review."
              : !screened ? "No screening result recorded."
              : typeof screened.detail === "string" && screened.detail.startsWith("Screened against:") ? "Screening recorded. No possible match was reported."
              : "No completed screening was reported. See the screening rule below."}</p>
          </div>
          {rules?.length ? <ul className="flex flex-col divide-y">
            {rules.map((rule, i) => <li key={`${rule.rule_id}-${i}`} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2"><RuleChip rule={rule} /><p className="text-sm font-medium">{copyText(rule.text)}</p>
                {rule.outcome && <span className="text-xs text-muted-foreground">{label(rule.outcome)}</span>}
              </div>
              <p className="wrap-anywhere text-sm text-muted-foreground">{rule.detail == null ? "No additional detail recorded." : display(rule.detail)}</p>
              {!!rule.evidence?.length && <ul className="space-y-1 text-sm">
                {rule.evidence.map((hit, index) => {
                  const url = safeLink(hit.url);
                  const name = hit.matched_name ?? hit.entity_id ?? "Match details";
                  return <li key={`${hit.entity_id}-${index}`} className="flex flex-wrap gap-x-2 wrap-anywhere">
                    {url ? <a href={url} className="text-link underline" target="_blank" rel="noreferrer">{copyText(name)}</a> : <span>{copyText(name)}</span>}
                    {hit.query && <span className="text-muted-foreground">Screened name {copyText(hit.query)}</span>}
                    {hit.dataset && <span className="text-muted-foreground">{copyText(hit.dataset)}</span>}
                    {hit.score != null && <span className="text-muted-foreground">Match score {display(hit.score)}</span>}
                  </li>;
                })}
              </ul>}
              {!!rule.facts?.length && <ul className="flex flex-col gap-1">
                {rule.facts.map((fact) => <li key={fact.fact_id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  {factIds.has(shortFact(fact.fact_id)) ? <FactLink id={fact.fact_id} openFact={openFact} /> : <span className="font-mono text-xs">{shortFact(fact.fact_id)}</span>}
                  <span>{label(fact.field)}</span><FactStateBadge state={fact.state} />
                  <span className="text-xs text-muted-foreground">{sourceLine(fact.source, fact.fetched_at)}{fact.fetched_at && " IST"}</span>
                </li>)}
              </ul>}
            </li>)}
          </ul> : <p className="text-sm text-muted-foreground">No rule details were recorded.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
