"use client";

import { useId, useState, type FormEvent } from "react";
import { MessageSquareReply } from "lucide-react";
import { ErrorAlert } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { answerSubmission } from "@/lib/data";
import { copyText, label } from "@/lib/format";
import type { AnswerResult, Question } from "@/lib/types";

const numericFields = new Set(["headcount", "office_count", "founded_year", "sum_insured"]);

export function BrokerAnswerPanel({ id, question, demo, waiting, onRecorded }: {
  id: string; question: Question; demo: boolean; waiting: boolean; onRecorded: (result: AnswerResult) => void;
}) {
  const formId = useId();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const busy = submitting || waiting;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const value = String(form.get("answer") ?? "").trim();
    const note = String(form.get("note") ?? "").trim();
    if (!value) {
      setError("Enter the broker’s answer.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await answerSubmission(id, { field: question.field, fact_id: question.fact_id, value, note: note || undefined }, demo);
      onRecorded(result);
    } catch (failure) {
      setError(failure);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><MessageSquareReply className="size-4 text-primary" aria-hidden="true" />Answer from broker</CardTitle>
        <CardDescription id={`${formId}-evidence`}>Assay records the answer with evidence weight 0. Verification still requires an independent source.</CardDescription>
      </CardHeader>
      <CardContent>
        <p id={`${formId}-question`} className="mb-4 text-sm font-medium">{copyText(question.text)}</p>
        <form onSubmit={submit} aria-busy={busy} className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field className="gap-1.5">
              <FieldLabel htmlFor={`${formId}-field`}>Field</FieldLabel>
              <Input id={`${formId}-field`} value={label(question.field)} readOnly className="min-h-10 bg-muted/50" />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor={`${formId}-fact`}>Fact ID</FieldLabel>
              <Input id={`${formId}-fact`} value={question.fact_id ?? "New claim"} readOnly className="min-h-10 bg-muted/50" />
            </Field>
          </div>
          <Field className="gap-1.5">
            <FieldLabel htmlFor={`${formId}-answer`}>Broker answer (required)</FieldLabel>
            <Input id={`${formId}-answer`} name="answer" required maxLength={1000} disabled={busy}
              inputMode={numericFields.has(question.field) ? "numeric" : undefined} autoComplete="off"
              aria-describedby={`${formId}-question ${formId}-evidence`} className="min-h-10" />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor={`${formId}-note`}>Note (optional)</FieldLabel>
            <Textarea id={`${formId}-note`} name="note" maxLength={1000} disabled={busy} autoComplete="off" rows={2} />
          </Field>
          {error != null && <ErrorAlert error={error} title="Could not record the broker answer" />}
          <Button type="submit" size="lg" className="min-h-10 self-start" disabled={busy}>
            {busy ? "Recording answer" : "Record answer and rerun"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
