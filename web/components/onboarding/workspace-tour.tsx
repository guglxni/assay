"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CircleHelp, X } from "lucide-react";
import { Popover } from "radix-ui";
import { Button } from "@/components/ui/button";
import "./workspace-tour.css";

interface TourStep {
  target: string;
  title: string;
  description: string;
}

const tours: Record<"dashboard" | "run", TourStep[]> = {
  dashboard: [
    { target: "queue-heading", title: "Underwrite group health cover", description: "Assay checks broker claims for small and mid-size companies, calculates an illustrative premium, and records a decision." },
    { target: "new-submission", title: "Start a submission", description: "Upload broker files, choose a synthetic sample to run through the API, or enter a company name." },
    { target: "queue-filters", title: "Find a submission", description: "Search or filter by decision. Open an applicant to see the evidence behind its run." },
    { target: "system-heading", title: "Check service status", description: "See which services the API reports and the remaining Crustdata credits when available." },
  ],
  run: [
    { target: "pipeline-heading", title: "Follow the run", description: "Watch the pipeline as Assay reads the submission, checks claims, prices the cover, and records the decision. Open Step details for source and model information." },
    { target: "evidence-heading", title: "Read the evidence", description: "Select a claim for its sources and fetch times. Verified means the evidence agrees, Differs means it disagrees, Could not verify means evidence is missing or too weak, Stale means evidence is too old, and Conflicting means sources disagree with one another." },
    { target: "decision-heading", title: "Read the decision", description: "Assay quotes, refers, or declines according to its guidelines. Each fired rule shows its reason and any linked evidence." },
    { target: "broker-heading", title: "Record the broker’s answer", description: "When a single answer could change a referral, Assay drafts a question. Enter the reply here to check it against the evidence and create a new revision." },
    { target: "record-heading", title: "Check the signed record", description: "Verify the decision record’s signature, open the standalone verifier, or download the audit chain as JSON." },
  ],
};

export function WorkspaceTour({ page, ready = true }: { page: keyof typeof tours; ready?: boolean }) {
  const steps = tours[page];
  const storageKey = `assay.tour.${page}.v1`;
  const popoverId = useId();
  const help = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const targetElement = useRef<HTMLElement | null>(null);
  const anchor = useRef({ getBoundingClientRect: () => (targetElement.current ?? help.current)?.getBoundingClientRect() ?? new DOMRect() });
  const [index, setIndex] = useState<number | null>(null);
  const step = index === null ? null : steps[index];

  useEffect(() => {
    if (!ready) return;
    try {
      if (localStorage.getItem(storageKey)) return;
    } catch {
      // Help remains available when the browser blocks local storage.
      return;
    }
    const id = requestAnimationFrame(() => setIndex((current) => current ?? 0));
    return () => cancelAnimationFrame(id);
  }, [ready, storageKey]);

  useEffect(() => {
    if (!step) return;
    const target = document.getElementById(step.target) ?? help.current;
    targetElement.current = target;
    target?.setAttribute("data-tour-highlight", "");
    target?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
    return () => {
      target?.removeAttribute("data-tour-highlight");
      targetElement.current = null;
    };
  }, [step]);

  function dismiss() {
    try {
      localStorage.setItem(storageKey, "seen");
    } catch {
      // The tour can still be closed when the browser blocks local storage.
    }
    setIndex(null);
  }

  return (
    <Popover.Root modal open={step !== null} onOpenChange={(open) => open ? setIndex(0) : dismiss()}>
      <Popover.Trigger asChild>
        <Button ref={help} variant="outline" size="lg" className="min-h-10" disabled={!ready}><CircleHelp aria-hidden="true" />Help</Button>
      </Popover.Trigger>
      <Popover.Anchor virtualRef={anchor} />
      {step && index !== null && <Popover.Portal>
        <Popover.Content aria-labelledby={`${popoverId}-title`} aria-describedby={`${popoverId}-description`}
          side="bottom" align="start" sideOffset={12} collisionPadding={12} updatePositionStrategy="always"
          onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus({ preventScroll: true }); }}
          onCloseAutoFocus={(event) => { event.preventDefault(); help.current?.focus(); }}
          className="assay-tour-popover z-50 max-w-[calc(100vw-24px)] overflow-y-auto rounded-lg border bg-card p-4 text-card-foreground shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 self-center">
              <p className="text-xs text-muted-foreground">Step {index + 1} of {steps.length}</p>
              <h2 ref={heading} id={`${popoverId}-title`} aria-describedby={`${popoverId}-description`} tabIndex={-1} className="mt-1 text-base font-semibold focus:outline-none">{step.title}</h2>
            </div>
            <Popover.Close asChild><Button variant="ghost" size="icon" className="size-10 shrink-0" aria-label="Close tour"><X aria-hidden="true" /></Button></Popover.Close>
          </div>
          <p id={`${popoverId}-description`} className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.description}</p>
          <div className="mt-4 flex flex-wrap justify-between gap-2">
            <Button variant="outline" className="min-h-10" disabled={index === 0} onClick={() => setIndex(index - 1)}>Previous</Button>
            <Button className="min-h-10" onClick={() => index === steps.length - 1 ? dismiss() : setIndex(index + 1)}>
              {index === steps.length - 1 ? "Done" : "Next"}
            </Button>
          </div>
          <Popover.Arrow className="fill-card" />
        </Popover.Content>
      </Popover.Portal>}
    </Popover.Root>
  );
}
