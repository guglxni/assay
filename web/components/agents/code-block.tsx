"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Terminal } from "@/components/ui/terminal";

export function CodeBlock({ title, code, label }: { title: string; code: string; label?: string }) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copyLabel = copyStatus === "copied" ? "Copied" : "Copy";

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }

  return (
    <figure className="min-w-0 overflow-hidden rounded-[var(--radius)] border border-[#234237] bg-[#0B1713] text-[#e3efeb]">
      <figcaption className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 border-b border-white/15 px-4 text-sm font-medium">
        <span className="py-2">{title}</span>
        <button
          type="button"
          onClick={copyCode}
          aria-label={`${copyLabel} ${label ?? title}`}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm text-[#b0dbcb] transition-colors hover:bg-white/10 focus-visible:outline-[#a7f3d0]"
        >
          {copyStatus === "copied" ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copyLabel}
        </button>
      </figcaption>
      <Terminal
        sequence={false}
        className="h-auto max-h-none max-w-none rounded-none border-0 bg-transparent [&>div:first-child]:hidden [&>pre]:px-4 [&_code]:block [&_code]:whitespace-pre-wrap [&_code]:[overflow-wrap:anywhere]"
      >
        <span className="font-mono text-xs leading-relaxed sm:text-[13px]">{code}</span>
      </Terminal>
      <span role="status" className={copyStatus === "failed" ? "block px-4 pb-3 text-sm" : "sr-only"}>
        {copyStatus === "copied" ? "Copied to clipboard." : copyStatus === "failed" ? "Could not copy. Select and copy the code above." : ""}
      </span>
    </figure>
  );
}
