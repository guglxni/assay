"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Calculator, ClipboardCheck, FileSignature, ListChecks } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BackLink, ErrorAlert, LoadingPanel, PageTitle } from "@/components/shared";
import { DecisionBanner, DecisionPanel } from "@/components/decision";
import { EvidenceTable } from "@/components/evidence";
import { PipelineProgress } from "@/components/pipeline-progress";
import { RecordPanel } from "@/components/record-panel";
import { useOpenSettings } from "@/components/shell";
import { StatusText } from "@/components/submission-list";
import { WorksheetTable } from "@/components/worksheet-table";
import { resumeSubmission, useSubmission } from "@/lib/data";
import { useSubmissionEvents } from "@/lib/events";
import { copyText, dateTime, display, evidenceAnchor } from "@/lib/format";

const tabs = [
  { value: "evidence", label: "Evidence", Icon: ListChecks },
  { value: "pricing", label: "Pricing", Icon: Calculator },
  { value: "decision", label: "Decision", Icon: ClipboardCheck },
  { value: "record", label: "Record", Icon: FileSignature },
] as const;

export function RunView({ id, initialTab }: { id: string; initialTab?: string }) {
  const request = useSubmission(id);
  const run = request.data?.data;
  const demo = request.data?.demo ?? false;
  const openSettings = useOpenSettings();
  const [tab, setTab] = useState(tabs.find(({ value }) => value === initialTab)?.value ?? "evidence");
  const [target, setTarget] = useState<string | null>(null);
  const [resuming, setResuming] = useState(false);
  const [resumeError, setResumeError] = useState<unknown>(null);
  const needsKey = Boolean(run?.steps.some(({ error }) => error?.toLowerCase().includes("llm key")));
  const active = !demo && (resuming || run?.status === "running" || run?.status === "received");
  const { mutate } = request;
  const refresh = useCallback(() => mutate(), [mutate]);
  const stream = useSubmissionEvents(id, active, refresh);

  function selectTab(value: string, anchor = "") {
    const next = tabs.find((item) => item.value === value)?.value ?? "evidence";
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "evidence") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    url.hash = anchor;
    window.history.replaceState(null, "", url);
  }

  function openFact(id: string) {
    const anchor = evidenceAnchor(id);
    selectTab("evidence", anchor);
    setTarget(anchor);
  }

  const hasRun = Boolean(run);
  useEffect(() => {
    if (!hasRun || tab !== "evidence") return;
    const anchor = target ?? window.location.hash.slice(1);
    if (!anchor.startsWith("fact-")) return;
    const frame = window.requestAnimationFrame(() => {
      const row = document.getElementById(anchor);
      row?.scrollIntoView({ block: "center" });
      row?.focus({ preventScroll: true });
      if (target) setTarget(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hasRun, tab, target]);

  async function resume() {
    if (resuming) return;
    setResuming(true);
    setResumeError(null);
    try {
      await resumeSubmission(id);
      await refresh();
    } catch (failure) {
      setResumeError(failure);
      await refresh();
    } finally {
      setResuming(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/">Back to submissions</BackLink>
      {!run ? request.error ? <ErrorAlert error={request.error} title="Could not load this submission" retry={() => void refresh()} />
        : <LoadingPanel label="Loading underwriting run" /> : <>
        <PageTitle title={run.applicant_name ? copyText(run.applicant_name) : "Underwriting run"} demo={demo}
          action={<div className="text-sm text-muted-foreground"><StatusText status={run.status} /></div>} />
        <div className="-mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="break-all font-mono">{id}</span>
          {dateTime(run.received_at) && <span>Received {dateTime(run.received_at)} IST</span>}
          {run.credits_used_total != null && <span>{display(run.credits_used_total)} Crustdata credits used</span>}
        </div>
        {request.error && <ErrorAlert error={request.error} title="Could not refresh the run" retry={() => void refresh()} />}
        {run.decision && <DecisionBanner outcome={run.decision.outcome} worksheet={run.worksheet} letter={Boolean(run.artifacts?.quote_letter_md)} id={id} />}
        <PipelineProgress steps={run.steps} active={active} connection={stream.connection} streamIssue={stream.issue} resuming={resuming}
          needsKey={needsKey} onSettings={openSettings} resume={!demo && (needsKey || run.status === "failed") ? () => void resume() : undefined} />
        {resumeError != null && <ErrorAlert error={resumeError} title="Could not resume this run" retry={() => void resume()} />}
        {!!stream.sourceErrors.length && <Alert>
          <AlertTriangle aria-hidden="true" /><AlertTitle>Source errors</AlertTitle>
          <AlertDescription><ul>{stream.sourceErrors.map(({ id, message }) => <li key={id}>{message}</li>)}</ul></AlertDescription>
        </Alert>}
        <Tabs value={tab} onValueChange={selectTab} className="min-w-0 gap-4">
          <div className="overflow-x-auto">
            <TabsList aria-label="Underwriting run details" className="grid h-11 w-full grid-cols-4 sm:flex sm:w-fit">
              {tabs.map(({ value, label, Icon }) => <TabsTrigger key={value} value={value} className="min-h-9 px-1 sm:px-4"><Icon className="hidden sm:block" aria-hidden="true" />{label}</TabsTrigger>)}
            </TabsList>
          </div>
          <TabsContent value="evidence"><EvidenceTable submission={run} /></TabsContent>
          <TabsContent value="pricing"><WorksheetTable worksheet={run.worksheet} facts={run.facts} openFact={openFact} /></TabsContent>
          <TabsContent value="decision"><DecisionPanel decision={run.decision} facts={run.facts} draft={run.artifacts?.broker_email_draft} openFact={openFact} /></TabsContent>
          <TabsContent value="record"><RecordPanel id={id} recordId={run.artifacts?.record_id} demo={demo}
            ended={["quoted", "referred", "declined", "failed"].includes(run.status)} /></TabsContent>
        </Tabs>
      </>}
    </div>
  );
}
