"use client";

import { Printer } from "lucide-react";
import { isValidElement, type ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BackLink, EmptyPanel, ErrorAlert, IllustrativeRate, LoadingPanel, PageTitle } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useSubmission } from "@/lib/data";
import { copyText, submissionPath } from "@/lib/format";

function readText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(readText).join(" ");
  if (isValidElement<{ children?: ReactNode }>(node)) return readText(node.props.children);
  return "";
}

function RateTag({ children }: { children: ReactNode }) {
  const text = readText(children);
  const rateLine = /(?:\brate\b|\bpremium\b).*(?:\bRs\b|\bINR\b|₹|\d)/i.test(text);
  return rateLine && !/illustrative rate/i.test(text) ? <> <IllustrativeRate /></> : null;
}

export function QuoteLetter({ id }: { id: string }) {
  const request = useSubmission(id);
  const letter = request.data?.data.artifacts?.quote_letter_md;
  return (
    <div className="flex flex-col gap-4">
      <div className="print-hidden"><BackLink href={submissionPath(id)}>Back to run</BackLink></div>
      <PageTitle title="Quote letter" className="print-hidden" demo={request.data?.demo}
        action={letter ? <Button size="lg" onClick={() => window.print()}><Printer aria-hidden="true" />Print letter</Button> : undefined} />
      {request.error && <ErrorAlert error={request.error} title="Could not load the quote letter" retry={() => void request.mutate()} />}
      {request.isLoading && <LoadingPanel label="Loading quote letter" />}
      {request.data && !letter && <div className="surface"><EmptyPanel title="No quote letter available" detail="A quote letter appears after Assay issues a quote." /></div>}
      {letter && <article className="surface letter-paper mx-auto w-full max-w-3xl p-5 sm:p-10">
        <div className="mb-5"><IllustrativeRate /></div>
        <div className="letter-markdown">
          <Markdown remarkPlugins={[remarkGfm]} skipHtml components={{
            p: ({ children }) => <p>{children}<RateTag>{children}</RateTag></p>,
            li: ({ children }) => <li>{children}<RateTag>{children}</RateTag></li>,
            img: () => null,
          }}>{copyText(letter)}</Markdown>
        </div>
      </article>}
    </div>
  );
}
