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

export default function NewPage() {
  const health = useHealth();
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || (!files.length && !text.trim())) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    if (text.trim()) form.append("text", text.trim());
    try {
      const result = await submit(form);
      void mutate(listKey);
      router.push(submissionPath(result.data.submission_id));
    } catch (failure) {
      setError(failure);
      setBusy(false);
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
              <DropZone files={files} onChange={setFiles} disabled={busy} />
              <Field>
                <FieldLabel htmlFor="broker-text">Pasted text</FieldLabel>
                <Textarea ref={textarea} id="broker-text" value={text} onChange={(event) => setText(event.target.value)} disabled={busy}
                  className="min-h-36 bg-card" placeholder="Please quote group health cover for Sahyadri Freight Systems. 120 employees." />
              </Field>
              {error != null && <ErrorAlert error={error} title="Could not submit the proposal" />}
              <Button type="submit" size="lg" className="w-fit" disabled={busy || (!files.length && !text.trim())}>
                {busy ? <><LoadingIcon />Submitting</> : <>Start underwriting<ArrowRight aria-hidden="true" /></>}
              </Button>
            </form>
          </CardContent>
        </Card>
        <TryCompany disabled={busy} onBuild={(submission) => {
          setText((previous) => previous.trim() ? `${previous.trim()}\n\n${submission}` : submission);
          textarea.current?.focus();
        }} />
      </div>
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
