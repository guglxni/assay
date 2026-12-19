"use client";

import { cn } from "cn";
import Link from "next/link";
import { SystemHealth } from "@/app/dashboard/system-health";
import { WorkspaceTour } from "@/components/onboarding/workspace-tour";
import { useRef, useState } from "react";
import { ArrowDownRight, ArrowLeftRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Clock3, GitFork, Minus, Plus, Search, TriangleAlert } from "lucide-react";
import { EmptyPanel, ErrorAlert, IllustrativeRate, LoadingPanel } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSubmission, useSubmissions } from "@/lib/data";
import { copyText, dateTime, money, number, outcomeLabels, statusLabels, submissionPath } from "@/lib/format";
import type { FactState, Outcome, Score, Status, SubmissionSummary } from "@/lib/types";

const outcomes = {
  quote: { className: "bg-secondary text-primary", Icon: Check },
  refer: { className: "bg-[#F5EBD9] text-[#734F12]", Icon: TriangleAlert },
  decline: { className: "bg-[#F5E8ED] text-destructive", Icon: ArrowDownRight },
};

const states = [
  { id: "verified", label: "Verified", Icon: Check },
  { id: "differs", label: "Differs", Icon: ArrowLeftRight },
  { id: "unverifiable", label: "Could not verify", Icon: Minus },
  { id: "stale", label: "Stale", Icon: Clock3 },
  { id: "conflicting", label: "Conflicting", Icon: GitFork },
] as const;

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  const { className, Icon } = outcomes[outcome];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium", className)}>
      <Icon className="size-3.5" aria-hidden="true" />{outcomeLabels[outcome]}
    </span>
  );
}

export function StatusText({ status }: { status: Status }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-xs", status === "failed" ? "text-destructive" : "text-muted-foreground")}>
      <span aria-hidden="true" className={cn("size-1.5 rounded-full bg-[var(--state-unverifiable)]",
        status === "running" && "bg-primary", status === "failed" && "bg-destructive",
        status === "quoted" && "bg-[var(--state-verified)]", status === "referred" && "bg-[var(--state-stale)]",
        status === "declined" && "bg-[var(--state-conflicting)]")} />
      {statusLabels[status] ?? status}
    </span>
  );
}

const pageSize = 12;
function NewSubmission({ id }: { id?: string }) {
  return <Button size="lg" className="h-auto min-h-10 max-w-full py-2 whitespace-normal" asChild>
    <Link id={id} href="/new"><Plus aria-hidden="true" />New submission</Link>
  </Button>;
}

export function SubmissionsList() {
  const request = useSubmissions();
  const rows = request.data?.data;
  const counts = { quote: 0, refer: 0, decline: 0, pending: 0 };
  for (const row of rows ?? []) counts[row.outcome ?? "pending"]++;
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [outcome, setOutcome] = useState("all");
  const [pageIndex, setPageIndex] = useState(0);
  const query = search.trim().toLowerCase();
  const filtered = rows?.filter((row) => {
    const matchesSearch = !query || [row.applicant_name, row.submission_id, row.quote_id].some((value) => value?.toLowerCase().includes(query));
    const matchesOutcome = outcome === "all" || (outcome === "pending" ? !row.outcome : row.outcome === outcome);
    return matchesSearch && matchesOutcome;
  }).sort((a, b) => Date.parse(b.received_at) - Date.parse(a.received_at));
  const matchCount = filtered?.length ?? 0;
  const page = Math.min(pageIndex, Math.max(0, Math.ceil(matchCount / pageSize) - 1));
  const visible = filtered?.slice(page * pageSize, (page + 1) * pageSize) ?? [];

  function clearFilters() {
    setSearch("");
    setOutcome("all");
    setPageIndex(0);
    searchInput.current?.focus();
  }

  return (
    <div className="flex flex-col gap-6 sm:gap-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="queue-heading" className="w-fit min-w-0 max-w-full wrap-anywhere text-[2rem] leading-[1.05] font-medium tracking-[-.02em] sm:text-[2.625rem]">Submission queue</h1>
        <div className="flex flex-wrap gap-2"><WorkspaceTour page="dashboard" /><NewSubmission id="new-submission" /></div>
      </header>
      <SystemHealth />
      {request.error && <ErrorAlert error={request.error} title="Could not load submissions" retry={() => void request.mutate()} />}
      <section className="surface min-w-0" aria-label="Submissions">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b p-4 sm:px-5">
          <div id="queue-filters" className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 basis-32 sm:w-64 sm:basis-auto">
              <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" aria-hidden="true" />
              <Input ref={searchInput} type="search" aria-label="Search submissions" placeholder="Search" className="h-10 bg-card pl-9"
                value={search} onChange={(event) => { setSearch(event.target.value); setPageIndex(0); }} />
            </div>
            <select className="native-select max-w-full shrink-0" aria-label="Filter by decision" value={outcome}
              onChange={(event) => { setOutcome(event.target.value); setPageIndex(0); }}>
              <option value="all">All decisions</option><option value="quote">Quote</option><option value="refer">Refer</option>
              <option value="decline">Decline</option><option value="pending">No decision</option>
            </select>
          </div>
          <span className="text-sm text-muted-foreground" role="status">
            {rows && (matchCount === rows.length ? `${rows.length} ${rows.length === 1 ? "submission" : "submissions"}` : `${matchCount} of ${rows.length} submissions`)}
          </span>
        </div>
        {rows && <dl aria-label="Decision counts" className="flex flex-wrap gap-x-5 gap-y-2 border-b px-4 py-2 text-sm text-muted-foreground sm:px-5">
          {(["quote", "refer", "decline", "pending"] as const).map((key) => <div key={key} className="flex gap-1.5">
            <dt>{key === "pending" ? "No decision" : outcomeLabels[key]}</dt><dd className="font-medium text-foreground tabular-nums">{number(counts[key])}</dd>
          </div>)}
        </dl>}
        {!rows && !request.error && <div className="p-4"><LoadingPanel label="Loading submissions" /></div>}
        {visible.length > 0 ? <SubmissionTable rows={visible} /> : rows && <EmptyPanel title={rows.length ? "No matching submissions" : "No submissions yet"}
          detail={rows.length ? undefined : "Upload broker files, choose a sample, or enter a company name."}
          action={rows.length ? <Button size="lg" variant="outline" onClick={clearFilters}>Clear filters</Button> : <NewSubmission />} />}
        {visible.length > 0 && <footer className="flex flex-wrap items-center justify-between gap-4 border-t px-4 py-3 sm:px-5">
          <ul aria-label="Fact states" className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-[var(--ink-2)]">
            {states.map(({ id, label, Icon }) => (
              <li key={id} className="flex items-center gap-1">
                <Icon className="size-3.5" style={{ color: `var(--state-${id})` }} aria-hidden="true" />{label}
              </li>
            ))}
          </ul>
          {matchCount > pageSize && <nav aria-label="Submission pages" className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{page * pageSize + 1} to {page * pageSize + visible.length} of {matchCount}</span>
            <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={page === 0} onClick={() => setPageIndex(page - 1)}><ChevronLeft aria-hidden="true" /></Button>
            <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={(page + 1) * pageSize >= matchCount} onClick={() => setPageIndex(page + 1)}><ChevronRight aria-hidden="true" /></Button>
          </nav>}
        </footer>}
      </section>
    </div>
  );
}

function SubmissionTable({ rows }: { rows: SubmissionSummary[] }) {
  return (
    <Table className="queue-table" role="table" aria-label="Submissions and underwriting decisions">
      <TableHeader role="rowgroup">
        <TableRow role="row">
          <TableHead scope="col" role="columnheader">Applicant</TableHead>
          <TableHead scope="col" role="columnheader">Received (IST)</TableHead>
          <TableHead scope="col" role="columnheader">Fact states</TableHead>
          <TableHead scope="col" role="columnheader">Outcome</TableHead>
          <TableHead scope="col" role="columnheader" className="text-right">Illustrative premium</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody role="rowgroup">
        {rows.map((row) => (
          <TableRow key={row.submission_id} role="row">
            <TableCell className="queue-applicant w-full md:w-auto" role="cell">
              <Link className="group flex min-h-10 min-w-0 items-center gap-2 rounded-sm hover:text-primary" href={submissionPath(row.submission_id)}>
                <span className="flex min-w-0 flex-col">
                  <span className="break-words font-medium group-hover:underline group-hover:underline-offset-4 md:max-w-64">{row.applicant_name ? copyText(row.applicant_name) : "Applicant pending"}</span>
                  <span className="max-w-full truncate font-mono text-xs text-muted-foreground" title={row.quote_id ?? row.submission_id}>{row.quote_id ?? row.submission_id}</span>
                </span>
                <ArrowUpRight className="ml-auto size-3.5 shrink-0 text-primary md:ml-1" aria-hidden="true" />
              </Link>
            </TableCell>
            <TableCell className="queue-received text-muted-foreground" role="cell">
              <span className="queue-mobile-label text-xs" aria-hidden="true">Received (IST)</span>
              {row.received_at ? <time dateTime={row.received_at}>{dateTime(row.received_at) ?? "Unavailable"}</time> : "Unavailable"}
            </TableCell>
            <TableCell className="queue-evidence" role="cell">
              <span className="queue-mobile-label text-xs text-muted-foreground" aria-hidden="true">Fact states</span>
              <QueueFacts row={row} />
            </TableCell>
            <TableCell className="queue-outcome" role="cell">
              <span className="queue-mobile-label text-right text-xs text-muted-foreground" aria-hidden="true">Outcome</span>
              {row.outcome ? <OutcomeBadge outcome={row.outcome} /> : <StatusText status={row.status} />}
            </TableCell>
            <TableCell className="queue-premium text-right" role="cell">
              {row.premium_inr == null ? <span className="text-muted-foreground"><span className="queue-mobile-label text-xs" aria-hidden="true">Premium</span>Unavailable</span> :
                <div className="flex flex-col items-end gap-0.5">
                  <span className="font-mono text-[.8125rem] font-medium">{money(row.premium_inr)}</span>
                  <IllustrativeRate />
                </div>}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function QueueFacts({ row }: { row: SubmissionSummary }) {
  if (!row.score) return <span className="text-xs text-muted-foreground">Pending</span>;
  if (!row.score.total) return <span className="text-xs text-muted-foreground">No checked facts</span>;
  if (row.score.verified === row.score.total) return <FactBar score={row.score} counts={{ verified: row.score.total }} />;
  return <FactBreakdown key={`${row.quote_id}:${row.status}`} id={row.submission_id} score={row.score} />;
}

function FactBreakdown({ id, score }: { id: string; score: Score }) {
  const run = useSubmission(id);
  const facts = run.data?.data.facts;
  if (!facts?.length) return <FactBar score={score} unavailable={Boolean(run.error || facts)} />;

  const counts: Partial<Record<FactState, number>> = {};
  for (const { state } of facts) counts[state] = (counts[state] ?? 0) + 1;
  return <FactBar score={{ total: facts.length, verified: counts.verified ?? 0 }} counts={counts} />;
}

function FactBar({ score, counts, unavailable }: {
  score: Pick<Score, "total" | "verified">;
  counts?: Partial<Record<FactState, number>>;
  unavailable?: boolean;
}) {
  const summary = `${score.verified} of ${score.total} verified`;
  const breakdown = counts ? states.flatMap(({ id, label }) => counts[id] ? [`${label}: ${counts[id]}`] : []).join(" · ") : null;
  const bar = (
    <span className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
      {counts ? states.map(({ id }) => counts[id] ? <span key={id} style={{ flex: counts[id], backgroundColor: `var(--state-${id})` }} /> : null) :
        <span style={{ width: `${score.verified / score.total * 100}%`, backgroundColor: "var(--state-verified)" }} />}
    </span>
  );

  return (
    <div className="flex w-full max-w-36 flex-col gap-1 text-xs text-muted-foreground md:min-w-27">
      {breakdown ? <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} role="img" className="cursor-default rounded-sm py-0.5" aria-label={breakdown}>{bar}</span>
        </TooltipTrigger>
        <TooltipContent>{breakdown}</TooltipContent>
      </Tooltip> : bar}
      <span>{summary}</span>
      {unavailable && <span className="text-destructive">State breakdown unavailable</span>}
    </div>
  );
}
