"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { cn } from "cn";
import { AlertTriangle, ArrowLeft, ArrowsUpFromLine, ArrowUpRight, Check, ChevronRight, CircleHelp, Clock3, GitCompareArrows, Minus } from "lucide-react";
import { AnimatePresence, motion, useAnimate, useReducedMotion } from "motion/react";
import { RecordToken } from "@/components/record-panel";
import { EmptyPanel } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { copyText, dateTime, display, evidenceAnchor, label, money, safeLink, shortFact, sourceLine, sourceName } from "@/lib/format";
import { readSession, writeSession } from "@/lib/session";
import type { Company, DecisionRule, Fact, FactState, Provenance, Score, Submission, TraceStop } from "@/lib/types";

const states = {
  verified: { label: "Verified", icon: Check },
  differs: { label: "Differs", icon: ArrowsUpFromLine },
  unverifiable: { label: "Could not verify", icon: Minus },
  stale: { label: "Stale", icon: Clock3 },
  conflicting: { label: "Conflicting", icon: GitCompareArrows },
};

export function FactStateBadge({ state }: { state: FactState }) {
  const { icon: Icon, label } = states[state];
  return <span className="assay-state" data-fact-state={state}><Icon aria-hidden="true" />{label}</span>;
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
        <Badge asChild variant="outline" className={cn("assay-disclosure max-w-full cursor-pointer whitespace-normal text-left", code ? "font-mono" : "text-muted-foreground")}>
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

function CompanyCard({ company }: { company: Company | null }) {
  if (!company) return <p className="text-sm text-[var(--ink-2,#3D424A)]">Company resolution pending.</p>;
  const { resolution } = company;
  return (
    <details className="assay-company">
      <summary>
        <span>Company resolution</span>
        <span>{copyText(company.primary_domain || company.name || "Unresolved")}</span>
      </summary>
      <div className="assay-company-details">
        <Value label="Resolved company" value={company.name} />
        <Value label="Crustdata company ID" value={company.crustdata_company_id == null ? null : String(company.crustdata_company_id)} />
        <Value label="Resolution method" value={resolution?.method ? label(resolution.method) : null} />
        {resolution?.confidence != null && <Value label="Resolution confidence" value={resolution.confidence.toFixed(2)} />}
        {!!resolution?.merge_log?.length && <details className="text-sm">
          <summary className="w-fit cursor-pointer text-link">Merge log ({resolution.merge_log.length})</summary>
          <pre className="mt-2 text-xs">{copyText(JSON.stringify(resolution.merge_log, null, 2))}</pre>
        </details>}
      </div>
    </details>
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
  return <div className="assay-observation">
    <p className="font-medium">{sourceLine(source, at)}{dateTime(at) && " IST"}</p>
    {fieldPath && <p className="break-all font-mono text-xs">{copyText(fieldPath)}</p>}
    {quote && <blockquote>{copyText(quote)}</blockquote>}
    <details>
      <summary>Raw value and source details</summary>
      <pre className="mt-2 text-xs">{value == null ? "Could not verify" : copyText(JSON.stringify(value, null, 2))}</pre>
      {endpoint && <Value label="Endpoint" value={endpoint} />}
      {snapshot && <div><span className="meta-label">Snapshot hash</span><p><RecordToken value={snapshot} /></p></div>}
      {weight != null && <Value label="Source weight" value={weight.toFixed(2)} />}
      {confidence != null && <Value label="Confidence" value={confidence.toFixed(2)} />}
    </details>
    {href && <a href={href} target="_blank" rel="noopener noreferrer" className="text-link inline-flex items-center gap-1">Open source <ArrowUpRight size={14} aria-hidden="true" /></a>}
  </div>;
}

const stopText: Record<TraceStop, string> = {
  settled: "Stopped: the evidence settled the claim",
  max_steps: "Stopped: reached the step limit, left unverified",
  budget: "Stopped: credit budget used up, left unverified",
  no_tools: "Fixed lookup: the model does not support tool calls",
  error: "Stopped: a tool failed, left unverified",
};

function SearchTrace({ fact }: { fact: Fact }) {
  const steps = fact.trace ?? [];
  if (!steps.length && !fact.trace_stop) return null;
  const credits = steps.reduce((sum, s) => sum + (s.credits ?? 0), 0);
  return (
    <section className="assay-inspector-part" aria-labelledby={`trace-${fact.fact_id}`}>
      <h4 id={`trace-${fact.fact_id}`}>Search trace</h4>
      <p className="text-sm text-muted-foreground">
        {steps.length} step{steps.length === 1 ? "" : "s"}{credits > 0 && <>, {credits.toLocaleString("en-IN", { maximumFractionDigits: 2 })} Crustdata credits</>}
        {fact.trace_stop && <>. {stopText[fact.trace_stop]}</>}
      </p>
      <ol className="mt-2 grid gap-1.5">
        {steps.map((s, i) => {
          const href = safeLink(s.url);
          return (
            <motion.li key={`${s.step}-${s.tool}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.35 }}
              className={cn("rounded-md border px-3 py-2 text-sm", s.ok ? "border-[var(--work-rule,#E3E1DB)]" : "border-red-200 bg-red-50/60")}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0"><span className="mr-2 tabular-nums text-muted-foreground">{s.step}</span><code className="font-mono text-[13px] text-[var(--accent,#0E5A4A)]">{s.tool}</code></span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{s.credits != null ? `${s.credits} cr` : "free"} · <time dateTime={s.at}>{dateTime(s.at)}</time></span>
              </div>
              {!!Object.keys(s.args ?? {}).length && <p className="mt-1 break-words font-mono text-xs text-muted-foreground">{Object.entries(s.args).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ")}</p>}
              <p className="mt-1 break-words">{s.ok ? copyText(s.summary) : <>Failed: {copyText(s.error ?? "unknown error")}</>}</p>
              {href && <a className="text-link mt-1 inline-flex items-center gap-1 text-xs" href={href} target="_blank" rel="noreferrer">Source <ArrowUpRight size={12} aria-hidden="true" /></a>}
            </motion.li>
          );
        })}
      </ol>
    </section>
  );
}

function Inspector({ fact, heading }: { fact: Fact; heading: React.RefObject<HTMLHeadingElement | null> }) {
  const anchor = evidenceAnchor(fact.fact_id);
  return (
    <aside className="assay-inspector assay-panel" aria-labelledby="evidence-inspector-heading" id="evidence-inspector">
      <header>
        <h3 id="evidence-inspector-heading" tabIndex={-1} ref={heading}>{label(fact.field)}</h3>
        <FactStateBadge state={fact.state} />
      </header>
      <section className="assay-inspector-part">
        <h4>Submitted claim</h4>
        <p className="assay-inspector-value">{display(fact.claimed_value)}</p>
        <div><ProvenanceChip provenance={fact.provenance} /></div>
        {fact.provenance?.quote && <blockquote>{copyText(fact.provenance.quote)}</blockquote>}
        {!!fact.provenance?.also_in?.length && <Value label="Also found in" value={fact.provenance.also_in} />}
        {!!fact.provenance?.variants?.length && <Value label="Variants" value={fact.provenance.variants} />}
        {fact.provenance?.staff != null && <Value label="Staff" value={fact.provenance.staff} />}
        {fact.provenance?.approximate && <p>Approximate claim</p>}
      </section>
      <section className="assay-inspector-part">
        <h4>Selected observation</h4>
        <p className="assay-inspector-value">{display(fact.observed)}</p>
        <ObservationDetails source={fact.source} at={fact.fetched_at} endpoint={fact.endpoint} fieldPath={fact.field_path}
          value={fact.observed} snapshot={fact.snapshot_hash} quote={fact.support_quote} url={fact.url} confidence={fact.confidence} />
        {!!fact.observations?.length && <details className="assay-observation-history">
          <summary>Observation history ({fact.observations.length})</summary>
          {fact.observations.map((observation) => <ObservationDetails key={observation.id} source={observation.source} at={observation.fetched_at}
            endpoint={observation.endpoint} fieldPath={observation.field_path} value={observation.value} snapshot={observation.snapshot_hash}
            quote={observation.support_quote} url={observation.url} confidence={observation.confidence} weight={observation.weight} />)}
        </details>}
      </section>
      <SearchTrace fact={fact} />
      <footer>
        <div className="min-w-0"><span className="meta-label">State rule</span><p className="break-words">{display(fact.rule)}</p></div>
        <OverrideDialog key={fact.fact_id} fact={fact} />
      </footer>
      <a className="assay-return-claim text-link" href={`#${anchor}`} onClick={(event) => {
        event.preventDefault();
        const trigger = document.getElementById(`${anchor}-select`);
        trigger?.scrollIntoView({ block: "center" });
        trigger?.focus({ preventScroll: true });
      }}><ArrowLeft size={14} aria-hidden="true" /> Back to claim</a>
    </aside>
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
    <Dialog open={open} onOpenChange={(isOpen) => {
      if (isOpen && !reason) setNextState(fact.state);
      setOpen(isOpen);
    }}>
      <DialogTrigger asChild><Button variant="outline" size="sm" className="min-h-10">Override{notes.length ? ` (${notes.length})` : ""}</Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Draft override for {shortFact(fact.fact_id)}</DialogTitle>
          <DialogDescription>Save a proposed state and reason in this browser tab.</DialogDescription>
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
    ? "Confidence is computed from source weight × freshness."
    : `Source weight ${weight.toFixed(2)} × freshness. Recorded confidence ${fact.confidence.toFixed(2)}.`;
  return <DisclosureChip text={fact.confidence.toFixed(2)} detail={text} code />;
}

const factTiming = { duration: 0.65, ease: [0.16, 1, 0.3, 1] as const };

function EvidenceRow({ fact, selected, onSelect }: { fact: Fact; selected: boolean; onSelect: () => void }) {
  const reducedMotion = useReducedMotion();
  const [row, animate] = useAnimate<HTMLTableRowElement>();
  const signature = JSON.stringify([fact.state, fact.claimed_value, fact.observed, fact.fetched_at, fact.confidence]);
  const previous = useRef(signature);
  const anchor = evidenceAnchor(fact.fact_id);
  const fetched = dateTime(fact.fetched_at);
  useEffect(() => {
    if (previous.current === signature) return;
    previous.current = signature;
    if (reducedMotion || !row.current) return;
    const animation = animate(row.current, { opacity: [0.62, 1] }, factTiming);
    return () => { animation.stop(); };
  }, [animate, reducedMotion, row, signature]);

  return (
    <motion.tr ref={row} role="row" id={anchor} data-selected={selected} className="assay-evidence-row"
      initial={reducedMotion ? false : { opacity: 0.62 }} animate={{ opacity: 1 }} transition={factTiming}>
      <th scope="row" role="rowheader">
        <button id={`${anchor}-select`} type="button" className="assay-claim-select" aria-pressed={selected}
          aria-controls="evidence-inspector" onClick={onSelect}>
          {label(fact.field)}<ChevronRight size={14} aria-hidden="true" />
        </button>
        <div className="assay-claim-value">{display(fact.claimed_value)}</div>
        <ProvenanceChip provenance={fact.provenance} />
      </th>
      <td role="cell" className="assay-observed"><span>Observed</span>{display(fact.observed)}</td>
      <td role="cell" className="assay-evidence-state"><FactStateBadge state={fact.state} /></td>
      <td role="cell" className="assay-evidence-source">
        <span>{sourceName(fact.source)}</span>
        <span>{fetched ? `Fetched ${fetched} IST` : "No fetch time"}</span>
        {fact.source && fact.source !== "crustdata" && <span className="assay-fallback">
          <AlertTriangle size={13} aria-hidden="true" />{fact.state === "verified" ? "Web-verified, lower confidence" : "Web source below verification threshold"}
        </span>}
      </td>
      <td role="cell" className="assay-evidence-confidence"><Confidence fact={fact} /></td>
    </motion.tr>
  );
}

export function EvidenceTable({ submission, selected, onSelect }: {
  submission: Submission; selected: string | null; onSelect: (anchor: string) => void;
}) {
  const { facts, claims, terms, answers, contradictions, decision, missing, security_notes } = submission;
  const comparedClaims = new Set(facts.map(({ claim_id }) => claim_id));
  const termIds = new Set(terms.map(({ claim_id }) => claim_id));
  const superseded = new Set(answers.flatMap(({ provenance }) => provenance.replaces_claim_ids ?? []));
  const pending = claims.filter(({ claim_id }) => !comparedClaims.has(claim_id) && !termIds.has(claim_id) && !superseded.has(claim_id));
  const current = facts.find(({ fact_id }) => evidenceAnchor(fact_id) === selected)
    ?? facts.find(({ field }) => field === "headcount") ?? facts[0];
  const inspectorHeading = useRef<HTMLHeadingElement>(null);

  function inspect(fact: Fact) {
    const anchor = evidenceAnchor(fact.fact_id);
    const url = new URL(window.location.href);
    url.searchParams.delete("tab");
    url.hash = anchor;
    window.history.replaceState(null, "", url);
    onSelect(anchor);
    requestAnimationFrame(() => {
      if (inspectorHeading.current) {
        inspectorHeading.current.closest("aside")?.scrollTo({ top: 0 });
        inspectorHeading.current.focus({ preventScroll: true });
        inspectorHeading.current.scrollIntoView({ block: "nearest" });
      }
    });
  }

  return (
    <section id="evidence" className="assay-run-section" aria-labelledby="evidence-heading">
      <div className="assay-evidence-heading">
        <h2 id="evidence-heading">Evidence</h2><ScoreLine score={submission.score} />
      </div>
      <CompanyCard company={submission.company} />
      <div className="assay-evidence-grid" data-inspector={Boolean(current)}>
        <div className="assay-evidence-board assay-panel">
          {facts.length || pending.length ? (
            <table className="assay-evidence-table" role="table" aria-label="Claim verification evidence">
              <thead role="rowgroup"><tr role="row">
                <th scope="col" role="columnheader">Claim</th><th scope="col" role="columnheader">Observed</th><th scope="col" role="columnheader">State</th>
                <th scope="col" role="columnheader">Source</th><th scope="col" role="columnheader"><abbr title="Confidence">Conf.</abbr></th>
              </tr></thead>
              <tbody role="rowgroup">
                <AnimatePresence initial={false}>
                  {facts.map((fact) => <EvidenceRow key={fact.fact_id} fact={fact} selected={fact === current} onSelect={() => inspect(fact)} />)}
                </AnimatePresence>
                {pending.map((claim) => <tr role="row" className="assay-pending-row" key={claim.claim_id}>
                  <th role="rowheader" scope="row">{label(claim.field)}<div>{display(claim.claimed)}</div><ProvenanceChip provenance={claim.provenance} /></th>
                  <td role="cell" colSpan={4}>{facts.length === 0
                    ? "Verification pending"
                    : claim.field === "office_count" ? "Checked against the offices listed in the submission" : "No public source check"}</td>
                </tr>)}
              </tbody>
            </table>
          ) : <EmptyPanel title="No claim evidence yet" detail="Claims and observations appear here as the pipeline records them." />}
        </div>
        {current && <Inspector fact={current} heading={inspectorHeading} />}
      </div>
      {!!decision?.rules_fired?.length && <div className="assay-inline-rules">
        <span>Rules fired</span>{decision.rules_fired.map((rule, i) => <RuleChip key={`${rule.rule_id}-${i}`} rule={rule} />)}
      </div>}
      {!!contradictions.length && <section className="surface p-4 sm:p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><GitCompareArrows className="size-4 text-[var(--state-conflicting,#9B3B63)]" aria-hidden="true" />Contradictions in the submission</h2>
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
    </section>
  );
}
