"use client";

import { Activity } from "lucide-react";
import { useState } from "react";
import { ChaosTable } from "@/components/chaos-table";
import { DemoBadge, EmptyPanel, ErrorAlert, LoadingIcon, LoadingPanel } from "@/components/shared";
import { Button } from "@/components/ui/button";
import type { DataResult } from "@/lib/api";
import { runChaos, useHealth } from "@/lib/data";
import type { ChaosResult } from "@/lib/types";
import "../s/workspace.css";

export default function ChaosPage() {
  const health = useHealth();
  const [result, setResult] = useState<DataResult<ChaosResult> | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function run() {
    if (working) return;
    setWorking(true);
    setError(null);
    setResult(null);
    try {
      setResult(await runChaos());
    } catch (failure) {
      setError(failure);
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="assay-work assay-tool">
      <header className="assay-tool-header">
        <div>
          <div className="flex flex-wrap items-center gap-3"><h1>Failure tests</h1>{(result?.demo ?? health.data?.demo) && <DemoBadge />}</div>
          <p>Check how the pipeline handles source failures, conflicting evidence and repeat submissions.</p>
        </div>
        <Button size="lg" onClick={() => void run()} disabled={working} aria-busy={working}>
          {working ? <LoadingIcon /> : <Activity aria-hidden="true" />}{working ? "Running failure tests" : "Run failure tests"}
        </Button>
      </header>
      {error != null && <ErrorAlert error={error} title="Could not run failure tests" retry={() => void run()} />}
      {working && <LoadingPanel label="Running failure tests" />}
      {result && <ChaosTable result={result.data} />}
      {!working && !result && error == null && <div className="surface"><EmptyPanel title="No results yet" detail="Run the tests to see what failed and how the pipeline responded." /></div>}
    </div>
  );
}
