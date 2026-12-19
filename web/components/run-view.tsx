"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SourceHealth } from "@/app/s/source-health";
import { WorkspaceTour } from "@/components/onboarding/workspace-tour";
import { BackLink, ErrorAlert, LoadingPanel } from "@/components/shared";
import { BrokerAnswerPanel } from "@/components/broker-answer";
import { DecisionBanner, DecisionPanel, QuestionCard } from "@/components/decision";
import { EvidenceTable } from "@/components/evidence";
import { PipelineProgress } from "@/components/pipeline-progress";
import { RecordPanel } from "@/components/record-panel";
import { RevisionHistory } from "@/components/revision-history";
import { useOpenSettings } from "@/components/shell";
import { WatcherPanel } from "@/components/watcher";
import { WorksheetTable } from "@/components/worksheet-table";
import { isRunInProgress, resumeSubmission, useSubmission } from "@/lib/data";
import { useSubmissionEvents } from "@/lib/events";
import { dateTime, evidenceAnchor, shortFact } from "@/lib/format";
import type { AnswerResult } from "@/lib/types";

const sections = [
  { id: "evidence", label: "Evidence" },
  { id: "decision", label: "Decision" },
  { id: "broker", label: "Broker" },
  { id: "pricing", label: "Pricing" },
  { id: "record", label: "Record" },
] as const;

export function RunView({ id, initialTab }: { id: string; initialTab?: string }) {
  const request = useSubmission(id);
  const run = request.data?.data;
  const openSettings = useOpenSettings();
  const [selected, setSelected] = useState<string | null>(null);
  const [resuming, setResuming] = useState(false);
  const [resumeError, setResumeError] = useState<unknown>(null);
  const [acceptedRevision, setAcceptedRevision] = useState(0);
  const pipelineStatus = useRef<HTMLHeadingElement>(null);
  const legacySection = sections.find((section) => section.id === initialTab)?.id;
  const needsKey = Boolean(run?.steps.some(({ error }) => error?.toLowerCase().includes("llm key")));
  const awaitingRevision = acceptedRevision > (run?.revision ?? 0);
  const inProgress = awaitingRevision || Boolean(run && isRunInProgress(run));
  const active = resuming || inProgress;
  const issued = run?.steps.some(({ name, status }) => name === "issue" && status === "done");
  const question = run?.decision?.question;
  const questionFactId = question?.fact_id;
  const questionFact = questionFactId ? run?.facts.find(({ fact_id }) => shortFact(fact_id) === shortFact(questionFactId)) : undefined;
  const intakeDone = run?.steps.some(({ name, status }) => name === "intake" && status === "done");
  const quoted = run?.decision?.outcome === "quote" && run.worksheet?.premium_inr != null;
  const { mutate } = request;
  const refresh = useCallback(() => mutate(), [mutate]);
  const stream = useSubmissionEvents(id, active, refresh);

  function answerRecorded(result: AnswerResult) {
    setAcceptedRevision(result.revision);
    pipelineStatus.current?.focus();
    void refresh();
  }

  const openFact = useCallback((factId: string) => {
    const anchor = evidenceAnchor(factId);
    const url = new URL(window.location.href);
    url.searchParams.delete("tab");
    url.hash = anchor;
    window.history.replaceState(null, "", url);
    setSelected(anchor);
    const trigger = document.getElementById(`${anchor}-select`);
    trigger?.scrollIntoView({ block: "center" });
    trigger?.focus({ preventScroll: true });
  }, []);

  const hasRun = Boolean(run);
  useEffect(() => {
    if (!hasRun) return;
    function followHash() {
      const hash = window.location.hash.slice(1);
      if (hash.startsWith("fact-")) {
        setSelected(hash);
        document.getElementById(hash)?.scrollIntoView({ block: "center" });
      } else if (!hash && legacySection) {
        document.getElementById(legacySection)?.scrollIntoView();
      }
    }
    const frame = requestAnimationFrame(followHash);
    window.addEventListener("hashchange", followHash);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", followHash);
    };
  }, [hasRun, legacySection]);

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
    <div className="assay-work assay-run">
      <div className="assay-run-top flex flex-wrap items-center justify-between gap-2">
        <BackLink href="/dashboard">Back to submissions</BackLink><WorkspaceTour page="run" ready={hasRun} />
      </div>
      {!run ? request.error ? <ErrorAlert error={request.error} title="Could not load this submission" retry={() => void refresh()} />
        : <LoadingPanel label="Loading underwriting run" /> : <>
        <DecisionBanner run={run} inProgress={inProgress} />
        {request.error && <ErrorAlert error={request.error} title="Could not refresh the run" retry={() => void refresh()} />}
        <div className="assay-run-meta">
          <h2 ref={pipelineStatus} tabIndex={-1} aria-live="polite">
            Revision {Math.max(run.revision, acceptedRevision)}{inProgress && (run.revision > 0 || awaitingRevision) && " · Rerunning"}
          </h2>
          {dateTime(run.received_at) && <span>Received {dateTime(run.received_at)} IST</span>}
        </div>
        <PipelineProgress steps={run.steps} llmCalls={run.llm_calls} active={active} connection={stream.connection} streamIssue={stream.issue} resuming={resuming}
          needsKey={needsKey} onSettings={openSettings} resume={needsKey || run.status === "failed" ? () => void resume() : undefined} />
        {resumeError != null && <ErrorAlert error={resumeError} title="Could not resume this run" retry={() => void resume()} />}
        <SourceHealth run={run} errors={stream.sourceErrors} />
        <nav className="assay-section-nav" aria-label="Run sections">
          {sections.map(({ id, label }) => <a key={id} href={`#${id}`}>{label}</a>)}
        </nav>
        <EvidenceTable submission={run} selected={selected} onSelect={setSelected} />
        {intakeDone && (!run.contradictions.length || !run.security_notes.length) && <ul aria-label="Submission checks" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {!run.contradictions.length && <li>No contradictions recorded.</li>}
          {!run.security_notes.length && <li>No security notes recorded.</li>}
        </ul>}
        <section id="decision" className="assay-run-section" aria-labelledby="decision-heading">
          <h2 id="decision-heading" className="w-fit">Decision</h2>
          <DecisionPanel decision={run.decision} facts={run.facts} openFact={openFact} />
        </section>
        <section id="broker" className="assay-run-section" aria-labelledby="broker-heading">
          <h2 id="broker-heading" className="w-fit">Broker</h2>
          {question ? <>
            <QuestionCard question={question} fact={questionFact} draft={run.artifacts?.broker_email_draft} openFact={openFact} />
            {issued ? <BrokerAnswerPanel key={run.revision} id={id} question={question} waiting={inProgress} onRecorded={answerRecorded} />
              : <p className="text-sm text-muted-foreground">The answer form is available once this decision is issued.</p>}
          </> : <p className="text-sm text-muted-foreground">No broker question recorded for this revision.</p>}
        </section>
        <section id="pricing" className="assay-run-section" aria-labelledby="pricing-section-heading">
          <h2 id="pricing-section-heading">Pricing</h2>
          <WorksheetTable worksheet={run.worksheet} facts={run.facts} openFact={openFact} />
          <WatcherPanel id={id} events={run.watch_events}
            canDeliver={Boolean(quoted && issued && !inProgress && run.facts.filter(({ field }) => field === "headcount").length === 1)} refresh={refresh} />
        </section>
        <section id="record" className="assay-run-section" aria-labelledby="record-heading">
          <h2 id="record-heading" className="w-fit">Record</h2>
          <div className="assay-run-meta"><span>Submission <span className="font-mono">{id}</span></span></div>
          <RecordPanel id={id} recordId={run.artifacts?.record_id} watchEventId={run.watch_events.at(-1)?.watch_event_id}
            ended={["quoted", "referred", "declined", "failed"].includes(run.status)} />
          <RevisionHistory id={id} revision={run.artifacts?.revision ?? null} recordId={run.artifacts?.record_id} answers={run.answers} />
        </section>
      </>}
    </div>
  );
}
