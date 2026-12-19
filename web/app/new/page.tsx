"use client";

import { ArrowDown, ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useSWRConfig } from "swr";
import { DropZone } from "@/components/drop-zone";
import { BackLink, ErrorAlert, LoadingIcon, PageTitle } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { listKey, submit, useHealth } from "@/lib/data";
import { submissionPath } from "@/lib/format";
import samples from "@/public/samples/index.json";

type Sample = (typeof samples)[number];

const sampleDetails: Record<string, string> = {
  "pune-clean": "Broker email, proposal and location schedule for a Pune logistics company.",
  "pune-messy": "Scanned proposal, informal email and a misspelled city.",
  contradictory: "The broker email and the proposal give different employee counts.",
  injected: "A proposal with a hidden instruction to approve the policy.",
  unknown: "A fictional applicant the pipeline cannot resolve.",
};

export default function NewPage() {
  const health = useHealth();
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [pendingSample, setPendingSample] = useState<string | null>(null);
  const [sampleError, setSampleError] = useState<{ folder: string; error: unknown } | null>(null);
  const submitting = busy || pendingSample !== null;

  async function startSubmission(attachments: File[], pastedText = "") {
    const form = new FormData();
    attachments.forEach((file) => form.append("files", file));
    if (pastedText) form.append("text", pastedText);
    const result = await submit(form);
    void mutate(listKey);
    router.push(submissionPath(result.data.submission_id));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || (!files.length && !text.trim())) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await startSubmission(files, text.trim());
    } catch (failure) {
      setError(failure);
      setBusy(false);
      inFlight.current = false;
    }
  }

  async function runSample(sample: Sample) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPendingSample(sample.folder);
    setSampleError(null);
    try {
      const attachments = await Promise.all(sample.files.map(async (name) => {
        const response = await fetch(`/samples/${encodeURIComponent(sample.folder)}/${encodeURIComponent(name)}`);
        if (!response.ok) throw new Error(`Could not load ${name} for ${sample.title} (HTTP ${response.status}).`);
        const blob = await response.blob();
        return new File([blob], name, { type: blob.type });
      }));
      await startSubmission(attachments);
    } catch (failure) {
      setSampleError({ folder: sample.folder, error: failure });
      setPendingSample(null);
      inFlight.current = false;
    }
  }

  return (
    <div className="flex flex-col gap-6 sm:gap-7">
      <div className="flex flex-col gap-2">
        <div className="lg:hidden"><BackLink href="/dashboard">Back to submissions</BackLink></div>
        <PageTitle title="New submission" demo={health.data?.demo}
          action={<a href="#samples" className="text-link inline-flex min-h-9 items-center gap-2 rounded-sm text-sm">Try a sample <ArrowDown className="size-4" aria-hidden="true" /></a>} />
      </div>
      <div className="surface grid min-w-0 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <form className="flex min-w-0 flex-col gap-5 p-4 sm:p-6" onSubmit={onSubmit} aria-busy={busy}>
          <h2 className="text-xl">Submission material</h2>
          <DropZone files={files} onChange={setFiles} disabled={submitting} />
          <Field className="gap-2">
            <FieldLabel htmlFor="broker-text">Pasted text</FieldLabel>
            <Textarea ref={textarea} id="broker-text" value={text} onChange={(event) => setText(event.target.value)} disabled={submitting}
              className="min-h-27 bg-card" placeholder="Paste the broker email or proposal details." />
          </Field>
          {error != null && <ErrorAlert error={error} title="Could not start underwriting" />}
          <Button type="submit" size="lg" className="h-auto min-h-10 w-fit max-w-full py-2 whitespace-normal" disabled={submitting || (!files.length && !text.trim())}>
            {busy ? <><LoadingIcon />Submitting</> : <>Start underwriting<ArrowRight aria-hidden="true" /></>}
          </Button>
        </form>
        <TryCompany disabled={submitting} onBuild={(submission) => {
          setText((previous) => previous.trim() ? `${previous.trim()}\n\n${submission}` : submission);
          textarea.current?.focus();
        }} />
      </div>
      <section id="samples" aria-labelledby="sample-heading" tabIndex={-1} className="surface scroll-mt-5">
        <header className="border-b p-4 sm:px-6">
          <h2 id="sample-heading" className="text-xl">Try a sample</h2>
          <p className="mt-1 text-sm text-muted-foreground">Ready-made broker submissions about real companies. Every claim is checked live against Crustdata and open sources.</p>
        </header>
        <ul className="divide-y">
          {samples.map((sample) => {
            const pending = pendingSample === sample.folder;
            return (
              <li key={sample.folder} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:flex-nowrap sm:gap-5 sm:px-6" aria-busy={pending}>
                <div className="min-w-0">
                  <h3 className="text-base">{sample.title}</h3>
                  <p className="mt-0.5 text-sm text-muted-foreground">{sampleDetails[sample.folder] ?? sample.description}</p>
                  {sampleError?.folder === sample.folder &&
                    <div className="mt-2"><ErrorAlert error={sampleError.error} title="Could not run the sample" /></div>}
                </div>
                <Button type="button" size="lg" variant="ghost" className="justify-start px-0 text-primary sm:px-3" disabled={submitting}
                  aria-label={`${pending ? "Submitting" : "Run sample"}, ${sample.title}`} onClick={() => runSample(sample)}>
                  {pending ? <><LoadingIcon />Submitting</> : <>Run sample<ArrowRight aria-hidden="true" /></>}
                </Button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function TryCompany({ onBuild, disabled }: { onBuild: (text: string) => void; disabled: boolean }) {
  const [company, setCompany] = useState("");
  function build(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = company.trim().replace(/\.+$/, "");
    const domain = String(form.get("domain") ?? "").trim();
    const lives = String(form.get("lives") ?? "").trim();
    if (!name) return;
    onBuild(`Please quote group health cover for ${name}${domain ? ` (${domain})` : ""}.${lives ? ` ${lives} employees.` : ""}`);
  }

  return (
    <section aria-labelledby="try-company-heading" className="min-w-0 rounded-b-lg border-t bg-background/60 p-4 sm:p-6 lg:rounded-l-none lg:rounded-r-lg lg:border-t-0 lg:border-l">
      <h2 id="try-company-heading" className="text-xl">Try a company</h2>
      <p className="mt-1 text-sm text-muted-foreground">Enter a company name to draft a short submission.</p>
      <form onSubmit={build} className="mt-5 flex flex-col gap-4">
        <FieldGroup className="gap-3.5">
          <Field className="gap-2"><FieldLabel htmlFor="trial-name">Company name</FieldLabel><Input required id="trial-name" autoComplete="organization"
            className="h-10 bg-card" disabled={disabled} value={company} onChange={(event) => setCompany(event.target.value)} /></Field>
          <Field className="gap-2"><FieldLabel htmlFor="trial-domain">Domain (optional)</FieldLabel><Input id="trial-domain" name="domain"
            autoComplete="off" spellCheck={false} className="h-10 bg-card" disabled={disabled} /></Field>
          <Field className="gap-2"><FieldLabel htmlFor="trial-lives">Employees (optional)</FieldLabel><Input id="trial-lives" name="lives"
            inputMode="numeric" pattern="[0-9]+" autoComplete="off" className="h-10 bg-card" disabled={disabled} /></Field>
        </FieldGroup>
        <Button type="submit" variant="outline" size="lg" className="h-auto min-h-10 w-fit max-w-full py-2 whitespace-normal" disabled={disabled || !company.trim()}>Add to pasted text<ArrowRight aria-hidden="true" /></Button>
      </form>
    </section>
  );
}
