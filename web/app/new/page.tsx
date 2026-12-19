"use client";

import { ArrowRight, Building2, FileText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useSWRConfig } from "swr";
import { DropZone } from "@/components/drop-zone";
import { BackLink, ErrorAlert, LoadingIcon, PageTitle } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { listKey, submit, useHealth } from "@/lib/data";
import { submissionPath } from "@/lib/format";
import samples from "@/public/samples/index.json";

type Sample = (typeof samples)[number];

export default function NewPage() {
  const health = useHealth();
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const textarea = useRef<HTMLTextAreaElement>(null);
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
    if (submitting || (!files.length && !text.trim())) return;
    setBusy(true);
    setError(null);
    try {
      await startSubmission(files, text.trim());
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  }

  async function runSample(sample: Sample) {
    if (submitting) return;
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
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <BackLink href="/">Back to submissions</BackLink>
      <PageTitle title="New submission" detail="Add the proposal, broker email or census to start an underwriting run." demo={health.data?.demo} />
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><FileText className="size-4 text-primary" aria-hidden="true" />Submission material</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-5" onSubmit={onSubmit} aria-busy={busy}>
              <DropZone files={files} onChange={setFiles} disabled={submitting} />
              <Field>
                <FieldLabel htmlFor="broker-text">Pasted text</FieldLabel>
                <Textarea ref={textarea} id="broker-text" value={text} onChange={(event) => setText(event.target.value)} disabled={submitting}
                  className="min-h-36 bg-card" placeholder="Please quote group health cover for Sahyadri Freight Systems. 120 employees." />
              </Field>
              {error != null && <ErrorAlert error={error} title="Could not submit the proposal" />}
              <Button type="submit" size="lg" className="w-fit" disabled={submitting || (!files.length && !text.trim())}>
                {busy ? <><LoadingIcon />Submitting</> : <>Start underwriting<ArrowRight aria-hidden="true" /></>}
              </Button>
            </form>
          </CardContent>
        </Card>
        <TryCompany disabled={submitting} onBuild={(submission) => {
          setText((previous) => previous.trim() ? `${previous.trim()}\n\n${submission}` : submission);
          textarea.current?.focus();
        }} />
      </div>
      <section aria-labelledby="sample-heading" className="flex flex-col gap-3">
        <div>
          <h2 id="sample-heading" className="text-lg font-semibold">Try a sample</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Every sample is synthetic. Samples that name a real company do so only to give live verification something to check.
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {samples.map((sample) => {
            const pending = pendingSample === sample.folder;
            return (
              <li key={sample.folder}>
                <Card className="h-full gap-4 py-4" aria-busy={pending}>
                  <CardHeader className="px-4">
                    <h3 className="font-semibold">{sample.title}</h3>
                    <CardDescription>{sample.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="mt-auto flex flex-col items-start gap-3 px-4">
                    {sampleError?.folder === sample.folder &&
                      <ErrorAlert error={sampleError.error} title="Could not run the sample" />}
                    <Button type="button" size="lg" variant="outline" disabled={submitting}
                      aria-label={`${pending ? "Submitting" : "Run this sample"}, ${sample.title}`} onClick={() => runSample(sample)}>
                      {pending ? <><LoadingIcon />Submitting</> : <>Run this sample<ArrowRight aria-hidden="true" /></>}
                    </Button>
                  </CardContent>
                </Card>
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
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Building2 className="size-4 text-primary" aria-hidden="true" />Try a company</CardTitle>
        <CardDescription>Build a short submission to review before starting the run.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={build} className="flex flex-col gap-4">
          <FieldGroup className="gap-4">
            <Field><FieldLabel htmlFor="trial-name">Company name</FieldLabel><Input required id="trial-name" autoComplete="organization"
              placeholder="Sahyadri Freight Systems" className="h-10 bg-card" value={company} onChange={(event) => setCompany(event.target.value)} /></Field>
            <Field><FieldLabel htmlFor="trial-domain">Domain (optional)</FieldLabel><Input id="trial-domain" name="domain"
              autoComplete="off" spellCheck={false} placeholder="sahyadrifreight.example" className="h-10 bg-card" /></Field>
            <Field><FieldLabel htmlFor="trial-lives">Employees (optional)</FieldLabel><Input id="trial-lives" name="lives"
              inputMode="numeric" pattern="[0-9]+" autoComplete="off" placeholder="120" className="h-10 bg-card" /></Field>
          </FieldGroup>
          <Button type="submit" variant="outline" size="lg" className="w-fit" disabled={disabled || !company.trim()}>Add to pasted text<ArrowRight aria-hidden="true" /></Button>
        </form>
      </CardContent>
    </Card>
  );
}
