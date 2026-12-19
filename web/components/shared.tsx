"use client";

import { AlertCircle, ArrowLeft, FlaskConical, Inbox, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/lib/api";

export function DemoBadge() {
  return <Badge variant="outline" className="gap-1.5 border-amber-200 bg-amber-50 text-amber-900"><FlaskConical aria-hidden="true" />Demo data</Badge>;
}

export function IllustrativeRate() {
  return <Badge variant="outline" className="border-neutral-200 bg-neutral-50 font-medium text-neutral-700">Illustrative rate</Badge>;
}

export function LoadingIcon() {
  return <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />;
}

export function ErrorAlert({ error, retry, title = "Could not complete the request" }: {
  error: unknown; retry?: () => void; title?: string;
}) {
  return (
    <Alert variant="destructive" role="alert">
      <AlertCircle aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{typeof error === "string" ? error : errorMessage(error)}</p>
        {retry && <Button size="sm" variant="outline" className="mt-1" onClick={retry}>Try again</Button>}
      </AlertDescription>
    </Alert>
  );
}

export function LoadingPanel({ label = "Loading" }: { label?: string }) {
  return (
    <div className="surface flex flex-col gap-3 p-5" role="status">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

export function EmptyPanel({ title, detail, action }: { title: string; detail?: string; action?: React.ReactNode }) {
  return (
    <Empty className="min-h-48 py-8">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Inbox aria-hidden="true" /></EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {detail && <EmptyDescription>{detail}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

export function PageTitle({ title, detail, action, demo, className }: {
  title: string; detail?: string; action?: React.ReactNode; demo?: boolean; className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="break-words text-2xl font-semibold tracking-tight md:text-[1.75rem]">{title}</h1>
          {demo && <DemoBadge />}
        </div>
        {detail && <p className="mt-1.5 text-sm text-muted-foreground">{detail}</p>}
      </div>
      {action}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="text-link inline-flex min-h-9 w-fit items-center gap-2 text-sm"><ArrowLeft className="size-4" aria-hidden="true" />{children}</Link>;
}
