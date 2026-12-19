"use client";

import { useRef, useState, type FormEvent } from "react";
import { cn } from "cn";
import { AlertTriangle, ArrowUpRight, Building2, Check, CircleHelp, Clock3, GitCompareArrows, X } from "lucide-react";
import { EmptyPanel } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { copyText, dateTime, display, evidenceAnchor, label, money, safeLink, shortFact, sourceLine } from "@/lib/format";
import { readSession, writeSession } from "@/lib/session";
import type { Company, DecisionRule, Fact, FactState, Provenance, Score, Submission } from "@/lib/types";

const states = {
  verified: { label: "Verified", icon: Check, color: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  differs: { label: "Differs", icon: X, color: "bg-rose-50 text-rose-700 ring-rose-200" },
  unverifiable: { label: "Could not verify", icon: CircleHelp, color: "bg-zinc-100 text-zinc-600 ring-zinc-200" },
  stale: { label: "Stale", icon: Clock3, color: "bg-amber-50 text-amber-800 ring-amber-200" },
  conflicting: { label: "Conflicting", icon: GitCompareArrows, color: "bg-violet-50 text-violet-700 ring-violet-200" },
};

export function FactStateBadge({ state }: { state: FactState }) {
  const { icon: Icon, label, color } = states[state];
  return <Badge className={cn("gap-1.5 border-transparent ring-1 ring-inset", color)}><Icon aria-hidden="true" />{label}</Badge>;
}

export function ProvenanceChip({ provenance }: { provenance: Provenance | null | undefined }) {
  if (!provenance) return <span className="text-xs text-muted-foreground">No document reference</span>;
  if (provenance.source === "broker_answer") {
    const at = dateTime(provenance.answered_at);
    return <DisclosureChip text={at ? `Broker answer, ${at} IST` : "Broker answer"}
      detail={copyText([provenance.quote, provenance.note, "Evidence weight 0"].filter(Boolean).join(". "))} />;
  }
  const reference = [
    provenance.file, provenance.page == null ? null : `p. ${provenance.page}`,
    [provenance.sheet, provenance.cell].filter(Boolean).join("!"),
  ].filter(Boolean).join(" · ") || "Document excerpt";
  return (
    <DisclosureChip text={copyText(reference)} detail={copyText(provenance.quote || "No excerpt was captured.")} />
  );
}

function DisclosureChip({ text, detail, code = false }: { text: string; detail: string; code?: boolean }) {
  const [pinned, setPinned] = useState(false);
  return (
    <Tooltip open={pinned || undefined} onOpenChange={(open) => { if (!open) setPinned(false); }}>
      <TooltipTrigger asChild>
        <Badge asChild variant="outline" className={cn("max-w-full cursor-pointer whitespace-normal text-left", code ? "font-mono" : "text-muted-foreground")}>
          <button type="button" onClick={() => setPinned((value) => !value)} aria-label={`${text}. ${detail}`}>{text}</button>
        </Badge>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-72 whitespace-normal break-words">{detail}</TooltipContent>
    </Tooltip>
  );
}

export function RuleChip({ rule }: { rule: DecisionRule }) {
  return <DisclosureChip text={rule.rule_id} detail={copyText(rule.text)} code />;
}

export function ScoreLine({ score }: { score: Score | null }) {
  if (!score) return <p className="text-sm text-muted-foreground">Verification score pending.</p>;
  return <p className="text-sm"><strong className="font-semibold">Verified {score.verified} of {score.total} claims</strong><span className="text-muted-foreground">, materiality-weighted {score.materiality_weighted.toFixed(2)}</span></p>;
}

export function CompanyCard({ company }: { company: Company | null }) {
  const resolution = company?.resolution;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Building2 className="size-4 text-primary" aria-hidden="true" />Company resolution</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {company ? <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Value label="Company" value={company.name} />
            <Value label="Primary domain" value={company.primary_domain} />
            <Value label="Crustdata company ID" value={company.crustdata_company_id == null ? null : String(company.crustdata_company_id)} />
            <Value label="Resolution" value={resolution?.method ? label(resolution.method) : null} />
          </div>
          {resolution?.confidence != null && <p className="text-sm text-muted-foreground">Resolution confidence {resolution.confidence.toFixed(2)}</p>}
          {!!resolution?.merge_log?.length && <details className="text-sm">
            <summary className="w-fit cursor-pointer text-link">Merge log ({resolution.merge_log.length})</summary>
            <pre className="mt-2 rounded-md bg-muted p-3 text-xs">{copyText(JSON.stringify(resolution.merge_log, null, 2))}</pre>
          </details>}
        </> : <p className="text-sm text-muted-foreground">No company record has been resolved yet.</p>}
      </CardContent>
    </Card>
  );
}

function Value({ label: name, value }: { label: string; value: unknown }) {
  return <div className="min-w-0"><div className="meta-label">{name}</div><div className="mt-1 break-words text-sm font-medium">{display(value)}</div></div>;
}

function ObservationDetails({ endpoint, fieldPath, value, source, at, snapshot, quote, url, confidence, weight }: {
  endpoint: string | null; fieldPath: string | null; value: unknown; source: string | null; at: string | null;
  snapshot: string | null; quote: string | null; url: string | null; confidence?: number | null; weight?: number | null;
}) {
  const href = safeLink(url);
  return <div className="flex min-w-0 flex-col gap-3 rounded-lg border p-3">
    <p className="text-sm font-medium">{sourceLine(source, at)}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {endpoint && <Value label="Endpoint" value={endpoint} />}
      {fieldPath && <Value label="Field path" value={fieldPath} />}
      {weight != null && <Value label="Source weight" value={weight.toFixed(2)} />}
      {confidence != null && <Value label="Confidence" value={confidence.toFixed(2)} />}
    </div>
    <div>
      <div className="meta-label">Raw value</div>
      <pre className="mt-1 rounded-md bg-muted p-2 font-mono text-xs">{value == null ? "Could not verify" : copyText(JSON.stringify(value, null, 2))}</pre>
    </div>
    {snapshot && <div><div className="meta-label">Snapshot hash</div><p className="mt-1 break-all font-mono text-xs">{snapshot}</p></div>}
    {quote && <blockquote className="border-l-2 pl-3 text-sm">{copyText(quote)}</blockquote>}
    {href && <a href={href} target="_blank" rel="noopener noreferrer" className="text-link flex min-w-0 items-start gap-1 text-sm"><span className="break-all">{href}</span><ArrowUpRight className="size-4 shrink-0" aria-hidden="true" /></a>}
  </div>;
}

export function SourceSheet({ fact }: { fact: Fact }) {
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet>
      <SheetTrigger asChild><Button variant="outline" size="sm" className="min-h-10 bg-card">View source</Button></SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg" onOpenAutoFocus={(event) => {
        event.preventDefault();
        title.current?.focus();
      }}>
        <SheetHeader className="p-5 pr-12">
          <SheetTitle ref={title} tabIndex={-1} className="text-lg">{label(fact.field)} · {shortFact(fact.fact_id)}</SheetTitle>
          <SheetDescription>Document provenance and verification observations.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-5 px-5 pb-5">
          <div className="flex flex-wrap items-center gap-2"><FactStateBadge state={fact.state} /><Badge variant="outline">State rule {fact.rule}</Badge></div>
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Submitted claim</h3>
            <Value label="Claimed value" value={fact.claimed_value} />
            <div><ProvenanceChip provenance={fact.provenance} /></div>
            {fact.provenance?.quote && <blockquote className="border-l-2 pl-3 text-sm">{copyText(fact.provenance.quote)}</blockquote>}
            {!!fact.provenance?.also_in?.length && <Value label="Also found in" value={fact.provenance.also_in} />}
            {!!fact.provenance?.variants?.length && <Value label="Variants" value={fact.provenance.variants} />}
            {fact.provenance?.staff != null && <Value label="Staff" value={fact.provenance.staff} />}
            {fact.provenance?.approximate && <Badge variant="outline">Approximate claim</Badge>}
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Selected observation</h3>
            <ObservationDetails source={fact.source} at={fact.fetched_at} endpoint={fact.endpoint} fieldPath={fact.field_path}
              value={fact.observed} snapshot={fact.snapshot_hash} quote={fact.support_quote} url={fact.url} confidence={fact.confidence} />
          </section>
          {!!fact.observations?.length && <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Observation history ({fact.observations.length})</h3>
            {fact.observations.map((observation) => <ObservationDetails key={observation.id} source={observation.source} at={observation.fetched_at}
              endpoint={observation.endpoint} fieldPath={observation.field_path} value={observation.value} snapshot={observation.snapshot_hash}
              quote={observation.support_quote} url={observation.url} confidence={observation.confidence} weight={observation.weight} />)}
          </section>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

type OverrideNote = { at: string; state: FactState; reason: string };

export function OverrideDialog({ fact }: { fact: Fact }) {
  const storageKey = `assay.override.${fact.fact_id}`;
  const [notes, setNotes] = useState<OverrideNote[]>(() => {
    try { return JSON.parse(readSession(storageKey) || "[]") as OverrideNote[]; } catch { return []; }
  });
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [nextState, setNextState] = useState<FactState>(fact.state);
  const [error, setError] = useState("");

  function save(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) return;
    const updated = [{ state: nextState, reason: reason.trim(), at: new Date().toISOString() }, ...notes];
    if (!writeSession(storageKey, JSON.stringify(updated))) {
      setError("Could not save the draft in this browser tab.");
      return;
    }
    setNotes(updated);
    setOpen(false);
    setReason("");
    setError("");
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="ghost" size="sm" className="min-h-10">Override{notes.length ? ` (${notes.length})` : ""}</Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Draft override for {shortFact(fact.fact_id)}</DialogTitle>
          <DialogDescription>Save a proposed change and its reason in this browser tab. The ledger currently accepts evidence from the pipeline.</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={save}>
          <Field>
            <FieldLabel htmlFor="override-state">Proposed state</FieldLabel>
            <select id="override-state" className="native-select" value={nextState} onChange={(event) => setNextState(event.target.value as FactState)}>
              {Object.entries(states).map(([value, config]) => <option key={value} value={value}>{config.label}</option>)}
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor="override-reason">Reason</FieldLabel>
            <Textarea id="override-reason" required value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <DialogFooter><Button type="submit" size="lg" disabled={!reason.trim()}>Save draft</Button></DialogFooter>
        </form>
        {!!notes.length && <details className="text-sm">
          <summary className="w-fit cursor-pointer text-link">Override drafts ({notes.length})</summary>
          <ul className="mt-3 flex flex-col gap-2">{notes.map((note) => <li key={note.at} className="rounded-md border p-2">
            <FactStateBadge state={note.state} /><p className="mt-1 break-words">{copyText(note.reason)}</p><p className="text-xs text-muted-foreground">{dateTime(note.at)} IST</p>
          </li>)}</ul>
        </details>}
      </DialogContent>
    </Dialog>
  );
}

function Confidence({ fact }: { fact: Fact }) {
  if (fact.confidence == null) return <span className="text-muted-foreground">Unavailable</span>;
  const selected = fact.observations?.find(({ source, fetched_at, field_path }) =>
    source === fact.source && fetched_at === fact.fetched_at && field_path === fact.field_path);
  const weight = selected?.weight;
  const text = weight == null
    ? "Confidence is computed from source weight × freshness. The source weight was not supplied."
    : `Source weight ${weight.toFixed(2)} × freshness; recorded confidence ${fact.confidence.toFixed(2)}.`;
  return <DisclosureChip text={fact.confidence.toFixed(2)} detail={text} code />;
}

export function EvidenceTable({ submission }: { submission: Submission }) {
  const { facts, claims, terms, answers, contradictions, decision, missing, security_notes } = submission;
  const comparedClaims = new Set(facts.map(({ claim_id }) => claim_id));
  const termIds = new Set(terms.map(({ claim_id }) => claim_id));
  const superseded = new Set(answers.flatMap(({ provenance }) => provenance.replaces_claim_ids ?? []));
  const pending = claims.filter(({ claim_id }) => !comparedClaims.has(claim_id) && !termIds.has(claim_id) && !superseded.has(claim_id));

  return (
    <div className="flex flex-col gap-4">
      <CompanyCard company={submission.company} />
      <section className="surface min-w-0" aria-labelledby="evidence-heading">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:px-5">
          <div><h2 id="evidence-heading" className="font-semibold">Claim evidence</h2><ScoreLine score={submission.score} /></div>
          {!!decision?.rules_fired?.length && <div className="flex flex-wrap items-center gap-2">
            <span className="meta-label">Rules fired</span>{decision.rules_fired.map((rule, i) => <RuleChip key={`${rule.rule_id}-${i}`} rule={rule} />)}
          </div>}
        </div>
        {facts.length || pending.length ? (
          <Table tabIndex={0} aria-label="Claim verification evidence">
            <TableHeader><TableRow>
              <TableHead scope="col">Claim</TableHead><TableHead scope="col">Observed</TableHead><TableHead scope="col">State</TableHead>
              <TableHead scope="col">Source · IST</TableHead><TableHead scope="col">Confidence</TableHead><TableHead scope="col">Action</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {facts.map((fact) => <TableRow key={fact.fact_id} id={evidenceAnchor(fact.fact_id)} tabIndex={-1} className="evidence-row scroll-mt-4">
                <TableCell className="min-w-44 max-w-72 align-top whitespace-normal">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-medium">{label(fact.field)}</span><span className="font-mono text-xs text-muted-foreground">{shortFact(fact.fact_id)}</span>
                  </div>
                  <p className="my-1 break-words">{display(fact.claimed_value)}</p><ProvenanceChip provenance={fact.provenance} />
                </TableCell>
                <TableCell className="min-w-32 max-w-56 align-top whitespace-normal break-words">{display(fact.observed)}</TableCell>
                <TableCell className="align-top"><FactStateBadge state={fact.state} /></TableCell>
                <TableCell className="min-w-40 max-w-56 align-top whitespace-normal text-xs text-muted-foreground">
                  <div>{sourceLine(fact.source, fact.fetched_at)}</div>
                  {fact.source && fact.source !== "crustdata" && <div className="mt-1.5 flex items-start gap-1.5 text-amber-900">
                    <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />{fact.state === "verified"
                      ? "Verified from a web source, lower confidence"
                      : "Web source found, below the verification bar"}
                  </div>}
                </TableCell>
                <TableCell className="align-top"><Confidence fact={fact} /></TableCell>
                <TableCell className="align-top"><div className="flex flex-col items-start gap-1">
                  <SourceSheet fact={fact} /><OverrideDialog fact={fact} />
                </div></TableCell>
              </TableRow>)}
              {pending.map((claim) => <TableRow key={claim.claim_id}>
                <TableCell className="whitespace-normal"><div className="font-medium">{label(claim.field)}</div><p className="my-1">{display(claim.claimed)}</p><ProvenanceChip provenance={claim.provenance} /></TableCell>
                <TableCell colSpan={5} className="text-muted-foreground">{facts.length === 0
                  ? "Verification pending"
                  : claim.field === "office_count"
                    ? "Not a sourced fact: checked against the offices listed in the submission"
                    : "Not checked against public sources"}</TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        ) : <EmptyPanel title="No claim evidence yet" detail="Claims and observations appear here as the pipeline records them." />}
      </section>
      {!!contradictions.length && <section className="surface p-4 sm:p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><GitCompareArrows className="size-4 text-violet-700" aria-hidden="true" />Contradictions in the submission</h2>
        <div className="grid gap-3">
          {contradictions.map(({ field, a, b, files }, index) => (
            <div key={`${field}-${index}`} className="rounded-md border p-3">
              <h3 className="mb-2 text-sm font-semibold">{label(field)}</h3>
              <div className="grid grid-cols-2 gap-3"><Value label={files?.[0] ? copyText(files[0]) : "First claim"} value={a} /><Value label={files?.[1] ? copyText(files[1]) : "Second claim"} value={b} /></div>
              {(files?.length ?? 0) > 2 && <p className="mt-2 text-xs text-muted-foreground">{files.slice(2).map(copyText).join(", ")}</p>}
            </div>
          ))}
        </div>
      </section>}
      {!!terms.length && <section className="surface p-4 sm:p-5">
        <h2 className="mb-3 font-semibold">Requested terms</h2>
        <dl className="grid gap-3 sm:grid-cols-2">{terms.map((term) => <div key={term.claim_id}>
          <dt className="meta-label">{label(term.field)}</dt><dd className="my-1 text-sm font-medium">{term.field === "sum_insured" && typeof term.claimed === "number" ? money(term.claimed) : display(term.claimed)}</dd><ProvenanceChip provenance={term.provenance} />
        </div>)}</dl>
      </section>}
      {!!missing.length && <Alert><CircleHelp aria-hidden="true" /><AlertTitle>Missing details</AlertTitle><AlertDescription>{missing.map(label).join(", ")}</AlertDescription></Alert>}
      {!!security_notes.length && <Alert><AlertTriangle aria-hidden="true" /><AlertTitle>Submission security notes</AlertTitle>
        <AlertDescription><ul>{security_notes.map((note, index) => <li key={index}>{copyText(note.file)}: {copyText(note.quote)}</li>)}</ul></AlertDescription>
      </Alert>}
    </div>
  );
}
