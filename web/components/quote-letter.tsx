"use client";

import { Printer } from "lucide-react";
import { isValidElement, type ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BackLink, EmptyPanel, ErrorAlert, IllustrativeRate, LoadingPanel, PageTitle } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { usePriorQuotes, useSubmission } from "@/lib/data";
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

export function QuoteLetter({ id, revision }: { id: string; revision?: number }) {
  const request = useSubmission(id);
  const artifacts = request.data?.data.artifacts;
  const issuedRevision = artifacts?.revision ?? 0;
  const historical = revision !== undefined && revision !== issuedRevision;
  const history = usePriorQuotes(id, historical ? issuedRevision : 0, artifacts?.record_id, request.data?.demo ?? false);
  const letter = historical ? history.data?.find((quote) => quote.revision === revision)?.letter : artifacts?.quote_letter_md;
  const loading = request.isLoading || history.isLoading;
  return (
    <div className="flex flex-col gap-4">
      <div className="print-hidden"><BackLink href={submissionPath(id)}>Back to run</BackLink></div>
      <PageTitle title={revision === undefined ? "Quote letter" : `Revision ${revision} letter`} className="print-hidden" demo={request.data?.demo}
        action={letter ? <Button size="lg" onClick={() => window.print()}><Printer aria-hidden="true" />Print letter</Button> : undefined} />
      {request.error && <ErrorAlert error={request.error} title="Could not load the quote letter" retry={() => void request.mutate()} />}
      {history.error && <ErrorAlert error={history.error} title="Could not load earlier revisions" retry={() => void history.mutate()} />}
      {loading && <LoadingPanel label="Loading quote letter" />}
      {request.data && !loading && !letter && !history.error && <div className="surface"><EmptyPanel title="No quote letter available"
        detail={historical ? "No letter is available for this revision." : "A quote letter appears after Assay issues a quote."} /></div>}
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
