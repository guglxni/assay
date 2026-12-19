"use client";

import { Check, Circle, CircleAlert, LoaderCircle, Radio, RotateCcw } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { motion, useReducedMotion } from "motion/react";
import { safeMessage } from "@/lib/api";
import { dateTime, display } from "@/lib/format";
import { stepNames, type Step, type StepName } from "@/lib/types";

const stepLabels: Record<StepName, string> = {
  intake: "Read submission", resolve: "Find company", verify: "Check claims",
  compare: "Compare", price: "Price", decide: "Decide", issue: "Issue",
};

const shortStepLabels: Record<StepName, string> = {
  intake: "Read", resolve: "Find", verify: "Check",
  compare: "Compare", price: "Price", decide: "Decide", issue: "Issue",
};

const stepStatus = {
  done: { Icon: Check, label: "Done" },
  running: { Icon: LoaderCircle, label: "Running" },
  error: { Icon: CircleAlert, label: "Error" },
  pending: { Icon: Circle, label: "Pending" },
};

export function PipelineProgress({ steps, active, connection, streamIssue, resume, resuming, needsKey, onSettings }: {
  steps: Step[]; active: boolean; connection: "connecting" | "live" | "reconnecting"; streamIssue: string | null;
  resume?: () => void; resuming: boolean; needsKey: boolean; onSettings: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const lookup = new Map(steps.map((step) => [step.name, step]));
  const completed = stepNames.filter((name) => lookup.get(name)?.status === "done").length;
  const hasDetails = steps.some((step) => step.summary || step.error || step.started_at || step.finished_at);
  const connectionLabel = { connecting: "Connecting", live: "Live updates", reconnecting: "Reconnecting" }[connection];

  return (
    <section className="assay-pipeline assay-panel" aria-labelledby="pipeline-heading">
      <div className="assay-pipeline-header">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="pipeline-heading" className="font-semibold">Underwriting pipeline</h2>
          <span className="text-xs text-muted-foreground">{completed} of {stepNames.length} steps complete</span>
        </div>
        {active && <Badge variant="outline" className={connection === "live" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : undefined}>
          <Radio aria-hidden="true" />{connectionLabel}
        </Badge>}
      </div>
      <div className="assay-rail">
        <div className="assay-rail-track" aria-hidden="true">
          <motion.div initial={false} animate={{ scaleX: Math.max(0, completed - 1) / (stepNames.length - 1) }}
            transition={{ duration: reducedMotion ? 0 : 0.65, ease: [0.16, 1, 0.3, 1] }} />
        </div>
        <ol aria-label="Pipeline steps">
          {stepNames.map((name) => {
            const status = lookup.get(name)?.status ?? "pending";
            const { Icon, label } = stepStatus[status];
            return (
              <li key={name} data-step-status={status} aria-current={status === "running" ? "step" : undefined}>
                <span className="assay-step-mark">
                  <Icon className={cn("size-3.5", status === "running" && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
                </span>
                <span className="assay-step-long">{stepLabels[name]}</span>
                <span className="assay-step-short" aria-hidden="true">{shortStepLabels[name]}</span>
                <span className="assay-step-status">{label}</span>
              </li>
            );
          })}
        </ol>
      </div>
      {(hasDetails || (active && streamIssue)) && <div className="assay-pipeline-details">
        {steps.filter(({ error }) => error).map(({ name, error }) => <p key={name} className="mb-2 break-words text-sm text-destructive" role="alert">
          <strong>{stepLabels[name]}.</strong> {safeMessage(error ?? "")}
        </p>)}
        {active && streamIssue && <p className="mb-2 text-sm text-muted-foreground" role="status">{streamIssue} Reconnecting while Assay checks for progress.</p>}
        {hasDetails && <details className="text-sm">
          <summary className="w-fit cursor-pointer text-link">Step details</summary>
          <dl className="mt-3 grid gap-2 lg:grid-cols-2">
            {stepNames.map((name) => {
              const step = lookup.get(name);
              if (!step || !(step.summary || step.error || step.started_at || step.finished_at)) return null;
              const at = dateTime(step.finished_at ?? step.started_at);
              return <div key={name} className="rounded-md border p-2.5">
                <dt className="font-medium">{stepLabels[name]}</dt>
                {step.summary != null && <dd className="mt-0.5 break-words text-muted-foreground">{safeMessage(display(step.summary))}</dd>}
                <dd className="mt-0.5 text-xs text-muted-foreground">Attempt {step.attempt}{at ? ` · ${at} IST` : ""}</dd>
              </div>;
            })}
          </dl>
        </details>}
      </div>}
      {(needsKey || resume) && <div className="mt-4 flex flex-wrap items-center gap-2">
        {needsKey && <Button type="button" size="lg" variant="outline" onClick={onSettings}>Open Settings</Button>}
        {resume && <Button type="button" size="lg" onClick={resume} disabled={resuming}>
          <RotateCcw className={resuming ? "animate-spin motion-reduce:animate-none" : undefined} aria-hidden="true" />{resuming ? "Resuming" : "Resume"}
        </Button>}
      </div>}
    </section>
  );
}
