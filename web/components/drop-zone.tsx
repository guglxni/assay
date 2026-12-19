"use client";

import { useRef, useState } from "react";
import { cn } from "cn";
import { FileText, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { number } from "@/lib/format";

const supported = [".eml", ".pdf", ".xlsx", ".csv", ".txt"];
const maxBytes = 10 * 1024 * 1024;

export function DropZone({ files, onChange, disabled }: {
  files: File[]; onChange: (files: File[]) => void; disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  function add(incoming: FileList | null) {
    if (!incoming || disabled) return;
    const next = [...files];
    const problems = [];
    for (const file of incoming) {
      if (!supported.some((extension) => file.name.toLowerCase().endsWith(extension))) {
        problems.push(`${file.name} uses an unsupported file type.`);
      } else if (file.size > maxBytes) {
        problems.push(`${file.name} is larger than 10 MB.`);
      } else if (!next.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) {
        next.push(file);
      }
    }
    setErrors(problems);
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className={cn("flex min-h-29 flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-input p-3.5 transition-colors sm:p-4", dragging ? "border-primary bg-secondary" : "bg-background")}
        onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
        onDrop={(event) => { event.preventDefault(); setDragging(false); add(event.dataTransfer.files); }}>
        <div className="flex items-start gap-2.5">
          <Upload className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium">Drop files here</p>
            <p id="upload-types" className="mt-1 text-xs text-muted-foreground">EML, PDF, XLSX, CSV or TXT, up to 10 MB per file</p>
          </div>
        </div>
        <input type="file" ref={input} className="hidden" aria-label="Submission files" disabled={disabled} multiple accept={supported.join(",")}
          onChange={(event) => { add(event.target.files); event.target.value = ""; }} />
        <Button ref={choose} type="button" variant="outline" className="min-h-10" onClick={() => input.current?.click()} disabled={disabled} aria-describedby="upload-types">Choose files</Button>
      </div>
      {!!errors.length && <ul className="list-disc pl-4 text-sm text-destructive" role="alert">{errors.map((error) => <li key={error}>{error}</li>)}</ul>}
      {!!files.length && <ul className="flex flex-col gap-2" aria-label="Selected files">
        {files.map((file, index) => (
          <li key={`${file.name}-${index}`} className="flex min-w-0 items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
            <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-all">{file.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{number(Math.ceil(file.size / 1024))} KB</span>
            <Button type="button" size="icon-lg" variant="ghost" aria-label={`Remove ${file.name}`} disabled={disabled}
              onClick={() => {
                onChange(files.filter((_, position) => position !== index));
                choose.current?.focus();
              }}><X aria-hidden="true" /></Button>
          </li>
        ))}
      </ul>}
    </div>
  );
}
