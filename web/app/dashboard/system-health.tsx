"use client";

import { safeMessage } from "@/lib/api";
import { useHealth } from "@/lib/data";
import { ErrorAlert } from "@/components/shared";
import { number } from "@/lib/format";
import type { Health } from "@/lib/types";

type WorkspaceHealth = Omit<Health, "credits_remaining"> & {
  credits_remaining?: number | { account?: { credits?: number | null } } | null;
  searxng?: string | null;
  sanctions_list?: string | null;
  sanctions?: string | null;
};

export function useSystemHealth() {
  const request = useHealth();
  const data: WorkspaceHealth | undefined = request.data?.data;
  return { ...request, data };
}

export function remainingCredits(health?: WorkspaceHealth) {
  const balance = health?.credits_remaining;
  return typeof balance === "number" ? balance : balance?.account?.credits ?? null;
}

export function SystemHealth() {
  const { data, error, mutate } = useSystemHealth();
  const credits = remainingCredits(data);
  const fallback = error ? "Unavailable" : data ? "Status not reported" : "Checking";
  const crustdata = data?.crustdata === "ok"
    ? credits == null ? "Available · Credit balance not reported" : `Available · ${number(credits)} credits left`
    : data?.crustdata;
  const statuses = [
    ["Crustdata", crustdata],
    ["LLM", data?.llm_server_default === true ? "Server model configured" : data?.llm_server_default === false ? "No server model configured" : null],
    ["SearXNG", data?.searxng],
    ["Sanctions list", data?.sanctions_list ?? data?.sanctions],
  ];

  return (
    <section className="rounded-lg border bg-card px-4 py-3 sm:px-5" aria-labelledby="system-heading">
      <h2 id="system-heading" className="w-fit font-semibold">System status</h2>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 text-sm lg:grid-cols-4">
        {statuses.map(([name, status]) => <div key={name} className="min-w-0">
          <dt className="font-medium">{name}</dt>
          <dd className="wrap-anywhere text-muted-foreground">{status ? safeMessage(status === "ok" ? "Available" : status) : fallback}</dd>
        </div>)}
      </dl>
      {error && <div className="mt-3"><ErrorAlert error={error} title="Could not check system status" retry={() => void mutate()} /></div>}
    </section>
  );
}
