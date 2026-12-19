"use client";

import { Check, Circle, CircleAlert, LoaderCircle, Radio, RotateCcw } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { safeMessage } from "@/lib/api";
import { dateTime, display } from "@/lib/format";
import { stepNames, type Step, type StepName } from "@/lib/types";

const stepLabels: Record<StepName, string> = {
  intake: "Read submission", resolve: "Find company", verify: "Check claims",
  compare: "Compare", price: "Price", decide: "Decide", issue: "Issue",
};

const stepStatus = {
  done: { Icon: Check, color: "bg-emerald-50 text-emerald-800 border-emerald-200", label: "Done" },
  running: { Icon: LoaderCircle, color: "bg-secondary text-secondary-foreground border-ring", label: "Running" },
  error: { Icon: CircleAlert, color: "bg-rose-50 text-rose-800 border-rose-200", label: "Error" },
  pending: { Icon: Circle, color: "bg-background text-muted-foreground", label: "Pending" },
};

export function PipelineProgress({ steps, active, connection, streamIssue, resume, resuming, needsKey, onSettings }: {
  steps: Step[]; active: boolean; connection: "connecting" | "live" | "reconnecting"; streamIssue: string | null;
  resume?: () => void; resuming: boolean; needsKey: boolean; onSettings: () => void;
}) {
  const lookup = new Map(steps.map((step) => [step.name, step]));
  const completed = stepNames.filter((name) => lookup.get(name)?.status === "done").length;
  const hasDetails = steps.some((step) => step.summary || step.error || step.started_at || step.finished_at);
  const connectionLabel = { connecting: "Connecting", live: "Live updates", reconnecting: "Reconnecting" }[connection];

  return (
    <section className="surface p-4 sm:p-5" aria-labelledby="pipeline-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 id="pipeline-heading" className="font-semibold">Underwriting pipeline</h2>
          <span className="text-xs text-muted-foreground">{completed} of {stepNames.length} steps complete</span>
        </div>
        {active && <Badge variant="outline" className={connection === "live" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : undefined}>
          <Radio aria-hidden="true" />{connectionLabel}
        </Badge>}
      </div>
      <Progress value={completed / stepNames.length * 100} aria-label="Underwriting pipeline progress" className="h-1.5 bg-muted" />
      <ol className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 min-[450px]:grid-cols-3 md:grid-cols-4 xl:grid-cols-7">
        {stepNames.map((name) => {
          const status = lookup.get(name)?.status ?? "pending";
          const { Icon, color, label } = stepStatus[status];
          return (
            <li key={name} className="flex min-w-0 items-center gap-2">
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border", color)}>
                <Icon className={cn("size-3.5", status === "running" && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
              </span>
              <div className="min-w-0"><div className="text-xs font-medium">{stepLabels[name]}</div><div className="text-xs text-muted-foreground">{label}</div></div>
            </li>
          );
        })}
      </ol>
      {(hasDetails || (active && streamIssue)) && <div className="mt-4 border-t pt-3">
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
