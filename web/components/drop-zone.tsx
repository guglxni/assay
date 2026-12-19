"use client";

import { useRef, useState } from "react";
import { cn } from "cn";
import { FileText, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { number } from "@/lib/format";

const supported = [".eml", ".pdf", ".xlsx", ".csv", ".txt"];
const maxBytes = 10 * 1024 * 1024;

export function DropZone({ files, onChange, disabled }: {
  files: File[]; onChange: (files: File[]) => void; disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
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
      <div className={cn("flex min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input p-4 text-center", dragging ? "bg-secondary" : "bg-background")}
        onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
        onDrop={(event) => { event.preventDefault(); setDragging(false); add(event.dataTransfer.files); }}>
        <UploadCloud className="size-6 text-primary" aria-hidden="true" />
        <span className="text-sm font-medium">Drop files here</span>
        <p id="upload-types" className="text-xs text-muted-foreground">EML, PDF, XLSX, CSV or TXT, up to 10 MB per file</p>
        <input type="file" ref={input} className="hidden" aria-label="Submission files" disabled={disabled} multiple accept={supported.join(",")}
          onChange={(event) => { add(event.target.files); event.target.value = ""; }} />
        <Button type="button" variant="outline" className="mt-1 min-h-10 bg-card" onClick={() => input.current?.click()} disabled={disabled} aria-describedby="upload-types">Choose files</Button>
      </div>
      {!!errors.length && <ul className="list-disc pl-4 text-sm text-destructive" role="alert">{errors.map((error) => <li key={error}>{error}</li>)}</ul>}
      {!!files.length && <ul className="flex flex-col gap-2" aria-label="Selected files">
        {files.map((file, index) => (
          <li key={`${file.name}-${index}`} className="flex min-w-0 items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
            <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{number(Math.ceil(file.size / 1024))} KB</span>
            <Button type="button" size="icon-lg" variant="ghost" aria-label={`Remove ${file.name}`} disabled={disabled}
              onClick={() => onChange(files.filter((_, position) => position !== index))}><X aria-hidden="true" /></Button>
          </li>
        ))}
      </ul>}
    </div>
  );
}
