"use client";

import { cn } from "cn";
import Link from "next/link";
import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, CircleCheck, ClipboardList, Clock3, Plus, Search, ShieldAlert } from "lucide-react";
import { EmptyPanel, ErrorAlert, IllustrativeRate, LoadingPanel, PageTitle } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useSubmissions } from "@/lib/data";
import { copyText, dateTime, money, outcomeLabels, statusLabels, submissionPath } from "@/lib/format";
import type { Outcome, Status, SubmissionSummary } from "@/lib/types";

const outcomes = {
  quote: { className: "border-emerald-200 bg-emerald-50 text-emerald-800", Icon: CircleCheck },
  refer: { className: "border-amber-200 bg-amber-50 text-amber-900", Icon: ShieldAlert },
  decline: { className: "border-rose-200 bg-rose-50 text-rose-800", Icon: ArrowDownRight },
};

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  const { className, Icon } = outcomes[outcome];
  return <Badge variant="outline" className={cn("gap-1.5", className)}><Icon aria-hidden="true" />{outcomeLabels[outcome]}</Badge>;
}

export function StatusText({ status }: { status: Status }) {
  return <span className={cn("inline-flex items-center gap-2 whitespace-nowrap", status === "failed" && "text-destructive")}>
    <span aria-hidden="true" className={cn("size-1.5 rounded-full bg-slate-400",
      status === "running" && "bg-sky-600", status === "failed" && "bg-rose-600",
      status === "quoted" && "bg-emerald-600", status === "referred" && "bg-amber-600", status === "declined" && "bg-rose-600")} />
    {statusLabels[status] ?? status}
  </span>;
}

const newSubmission = <Button size="lg" asChild><Link href="/new"><Plus aria-hidden="true" />New submission</Link></Button>;

export function SubmissionsList() {
  const request = useSubmissions();
  const rows = request.data?.data;
  const [search, setSearch] = useState("");
  const [outcome, setOutcome] = useState("all");
  const query = search.trim().toLowerCase();
  const filtered = rows?.filter((row) => {
    const matchesSearch = [row.applicant_name, row.submission_id, row.quote_id].some((value) => value?.toLowerCase().includes(query)) || !query;
    const matchesOutcome = outcome === "all" || (outcome === "pending" ? !row.outcome : row.outcome === outcome);
    return matchesSearch && matchesOutcome;
  }).sort((a, b) => Date.parse(b.received_at) - Date.parse(a.received_at));

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Submissions" detail="Review group health submissions, evidence and decisions." action={newSubmission} demo={request.data?.demo} />
      {request.error && <ErrorAlert error={request.error} title="Could not load submissions" retry={() => void request.mutate()} />}
      {rows && <SummaryCards rows={rows} />}
      <section className="surface min-w-0" aria-labelledby="submission-queue">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:px-5">
          <div>
            <h2 id="submission-queue" className="font-semibold">Submission queue</h2>
            {rows && <p className="mt-0.5 text-xs text-muted-foreground">{filtered?.length} of {rows.length} shown</p>}
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative min-w-36 flex-1">
              <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" aria-hidden="true" />
              <Input type="search" aria-label="Search submissions" placeholder="Search submissions" className="h-10 bg-card pl-9"
                value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
            <select className="native-select" aria-label="Filter by decision" value={outcome} onChange={(event) => setOutcome(event.target.value)}>
              <option value="all">All decisions</option><option value="quote">Quote</option><option value="refer">Refer</option>
              <option value="decline">Decline</option><option value="pending">Pending</option>
            </select>
          </div>
        </div>
        {!rows && !request.error && <div className="p-4"><LoadingPanel label="Loading submissions" /></div>}
        {filtered?.length ? <SubmissionTable rows={filtered} /> : rows && <EmptyPanel title={rows.length ? "No matching submissions" : "No submissions yet"}
          detail={rows.length ? "Clear the search and decision filter to see the full queue." : "Upload a proposal or paste a broker email to start a run."}
          action={rows.length ? <Button size="lg" variant="outline" onClick={() => { setSearch(""); setOutcome("all"); }}>Clear filters</Button> : newSubmission} />}
        {rows && <div className="flex items-center justify-between gap-3 border-t px-4 py-3 text-xs text-muted-foreground sm:px-5">
          <span>Received times in IST</span><span>{rows.length} {rows.length === 1 ? "submission" : "submissions"}</span>
        </div>}
      </section>
    </div>
  );
}

function SummaryCards({ rows }: { rows: SubmissionSummary[] }) {
  const cards = [
    { label: "Total submissions", value: rows.length, Icon: ClipboardList, color: "bg-secondary text-secondary-foreground" },
    { label: "In progress", value: rows.filter(({ status }) => status === "running" || status === "received").length, Icon: Clock3, color: "bg-sky-50 text-sky-800" },
    { label: "Quoted", value: rows.filter(({ outcome }) => outcome === "quote").length, Icon: CircleCheck, color: "bg-emerald-50 text-emerald-800" },
    { label: "Referred", value: rows.filter(({ outcome }) => outcome === "refer").length, Icon: ShieldAlert, color: "bg-amber-50 text-amber-900" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Queue overview">
      {cards.map(({ label, Icon, color, value }) => (
        <Card key={label} className="gap-2">
          <CardHeader className="flex items-center gap-2.5">
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-md", color)}><Icon className="size-4" aria-hidden="true" /></span>
            <CardTitle className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</CardTitle>
          </CardHeader>
          <CardContent><span className="text-2xl font-semibold tracking-tight">{value}</span></CardContent>
        </Card>
      ))}
    </div>
  );
}

function SubmissionTable({ rows }: { rows: SubmissionSummary[] }) {
  return (
    <Table tabIndex={0} aria-label="Submissions and underwriting decisions">
      <TableHeader>
        <TableRow>
          <TableHead scope="col">Applicant</TableHead><TableHead scope="col">Status</TableHead><TableHead scope="col">Decision</TableHead>
          <TableHead scope="col">Premium</TableHead><TableHead scope="col">Evidence</TableHead><TableHead scope="col">Received</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.submission_id}>
            <TableCell>
              <Link className="group flex min-h-11 min-w-48 items-center gap-3" href={submissionPath(row.submission_id)}>
                <span className="grid size-8 shrink-0 place-items-center rounded-md border bg-background text-muted-foreground"><ClipboardList className="size-4" aria-hidden="true" /></span>
                <span className="flex max-w-56 flex-col truncate">
                  <span className="truncate font-medium group-hover:underline">{row.applicant_name ? copyText(row.applicant_name) : "Applicant pending"}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">{row.quote_id ?? row.submission_id}</span>
                </span>
                <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </TableCell>
            <TableCell><StatusText status={row.status} /></TableCell>
            <TableCell>{row.outcome ? <OutcomeBadge outcome={row.outcome} /> : <span className="text-muted-foreground">Pending</span>}</TableCell>
            <TableCell>{row.premium_inr == null ? <span className="text-muted-foreground">Unavailable</span> :
              <div className="flex flex-col items-start gap-0.5"><span className="font-medium">{money(row.premium_inr)}</span><IllustrativeRate /></div>}</TableCell>
            <TableCell>{row.score ? <span><strong className="font-medium">{row.score.verified} of {row.score.total}</strong> <span className="text-muted-foreground">verified</span></span> : <span className="text-muted-foreground">Pending</span>}</TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(row.received_at) ?? "Unavailable"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
