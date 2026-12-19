"use client";

import { Activity, RotateCcw } from "lucide-react";
import { useState } from "react";
import { ChaosTable } from "@/components/chaos-table";
import { PipelineProgress } from "@/components/pipeline-progress";
import { VerificationBadge } from "@/components/record-panel";
import { DemoBadge, EmptyPanel, ErrorAlert, LoadingIcon, LoadingPanel } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DataResult } from "@/lib/api";
import { runChaos, useHealth } from "@/lib/data";
import { mockCrashResume, mockCrashSnapshot } from "@/lib/mock";
import type { ChaosResult } from "@/lib/types";
import "../s/workspace.css";

export default function ChaosPage() {
  const health = useHealth();
  const [result, setResult] = useState<DataResult<ChaosResult> | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [snapshot, setSnapshot] = useState<ReturnType<typeof mockCrashSnapshot> | null>(null);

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
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">Kill and resume <DemoBadge /></CardTitle>
          <CardDescription>Simulate a worker stopping during verification and compare the quote reference after resuming.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="lg" variant="outline" onClick={() => setSnapshot(mockCrashSnapshot())} disabled={Boolean(snapshot && !snapshot.resumed)}>
              Kill demo worker
            </Button>
            <Button size="lg" disabled={!snapshot || snapshot.resumed} onClick={() => {
              if (snapshot) setSnapshot(mockCrashResume(snapshot));
            }}><RotateCcw aria-hidden="true" />Resume demo run</Button>
          </div>
          {snapshot && <>
            <PipelineProgress steps={snapshot.steps} active={false} connection="connecting" streamIssue={null} resuming={false}
              needsKey={false} onSettings={() => {}} />
            {snapshot.resumed && <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
              <VerificationBadge valid={snapshot.before === snapshot.after} validLabel="Same quote ID" invalidLabel="Quote ID differs" />
              <span>Before <span className="font-mono text-xs">{snapshot.before}</span></span>
              <span>After <span className="font-mono text-xs">{snapshot.after}</span></span>
            </div>}
          </>}
        </CardContent>
      </Card>
    </div>
  );
}
