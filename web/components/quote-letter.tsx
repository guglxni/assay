"use client";

import { Printer } from "lucide-react";
import { isValidElement, type ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BackLink, DemoBadge, EmptyPanel, ErrorAlert, IllustrativeRate, LoadingPanel } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { usePriorQuotes, useSubmission } from "@/lib/data";
import { copyText, submissionPath } from "@/lib/format";

function readText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(readText).join(" ");
  if (isValidElement<{ children?: ReactNode }>(node)) return readText(node.props.children);
  return "";
}

function keepNumbersTogether(children: ReactNode): ReactNode {
  if (Array.isArray(children)) return children.map(keepNumbersTogether);
  if (typeof children !== "string") return children;
  return children.split(/(\d+(?:(?:,|\.)\d+)+)/g).map((part, index) => index % 2
    ? <span key={index} className="assay-letter-number">{part}</span>
    : part);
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
    <div className="assay-work assay-tool assay-letter">
      <div className="print-hidden"><BackLink href={submissionPath(id)}>Back to run</BackLink></div>
      <header className="assay-tool-header print-hidden">
        <h1>{revision === undefined ? "Quote letter" : `Revision ${revision} letter`}</h1>
        {letter && <Button size="lg" variant="outline" onClick={() => window.print()}><Printer aria-hidden="true" />Print letter</Button>}
      </header>
      {request.error && <ErrorAlert error={request.error} title="Could not load the quote letter" retry={() => void request.mutate()} />}
      {history.error && <ErrorAlert error={history.error} title="Could not load earlier revisions" retry={() => void history.mutate()} />}
      {loading && <LoadingPanel label="Loading quote letter" />}
      {request.data && !loading && !letter && !history.error && <div className="surface"><EmptyPanel title="No quote letter available"
        detail={historical ? "No letter is available for this revision." : "The letter appears after the issue step records it."} /></div>}
      {letter && <article className="assay-panel letter-paper">
        <div className="mb-5 flex flex-wrap gap-2"><IllustrativeRate />{request.data?.demo && <DemoBadge />}</div>
        <div className="letter-markdown">
          <Markdown remarkPlugins={[remarkGfm]} skipHtml components={{
            p: ({ children }) => <p>{keepNumbersTogether(children)}<RateTag>{children}</RateTag></p>,
            li: ({ children }) => <li>{keepNumbersTogether(children)}<RateTag>{children}</RateTag></li>,
            strong: ({ children }) => <strong>{keepNumbersTogether(children)}</strong>,
            td: ({ children, style }) => <td style={style}>{keepNumbersTogether(children)}</td>,
            h1: ({ children }) => <h2 className="assay-letter-title">{children}</h2>,
            img: () => null,
          }}>{copyText(letter)}</Markdown>
        </div>
      </article>}
    </div>
  );
}
