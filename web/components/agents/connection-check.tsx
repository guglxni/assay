"use client";

import { CheckCircle2, Plug } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "./code-block";
import { checkMcpConnection, configuredEndpoint, hostedEndpoint, initializeCommand, McpNetworkError } from "./mcp";

type CheckState =
  | { status: "idle" | "checking" }
  | { status: "connected"; result: Awaited<ReturnType<typeof checkMcpConnection>> }
  | { status: "error"; message: string; network: boolean };

export function ConnectionCheck() {
  const [endpoint, setEndpoint] = useState(configuredEndpoint);
  const [check, setCheck] = useState<CheckState>({ status: "idle" });
  const running = useRef<AbortController | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => () => running.current?.abort(), []);

  async function runCheck() {
    if (running.current) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(new Error("The connection check timed out after 12 seconds.")), 12_000);
    running.current = controller;
    setCheck({ status: "checking" });

    try {
      const result = await checkMcpConnection(endpoint, controller.signal);
      setCheck({ status: "connected", result });
    } catch (error) {
      const cause = controller.signal.aborted ? controller.signal.reason : error;
      setCheck({
        status: "error",
        message: cause instanceof Error ? cause.message : String(cause),
        network: cause instanceof McpNetworkError,
      });
    } finally {
      window.clearTimeout(timeout);
      running.current = null;
    }
  }

  const checking = check.status === "checking";

  return (
    <section aria-labelledby="mcp-check-title" className="relative min-w-0 self-start rounded-[var(--radius)] border bg-[var(--surface)] p-5 sm:p-6">
      {checking && !reducedMotion && <BorderBeam size={70} duration={4} colorFrom="#0E5A4A" colorTo="#75B8A0" />}
      <h2 id="mcp-check-title" className="text-2xl font-medium tracking-tight">Check the connection</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">Ask the server which tools are available.</p>
      {configuredEndpoint !== hostedEndpoint && (
        <label className="mt-5 grid gap-1.5 text-sm font-medium">
          API endpoint
          <select
            className="min-h-11 w-full min-w-0 rounded-lg border bg-[var(--paper)] px-3 disabled:opacity-70"
            value={endpoint}
            disabled={checking}
            onChange={(event) => {
              setEndpoint(event.target.value);
              setCheck({ status: "idle" });
            }}
          >
            <option value={configuredEndpoint}>Configured API</option>
            <option value={hostedEndpoint}>Hosted Assay API</option>
          </select>
        </label>
      )}
      <p className="mt-3 break-all font-mono text-xs leading-relaxed text-[var(--ink-2)]">{endpoint}</p>
      <Button
        type="button"
        onClick={runCheck}
        aria-disabled={checking}
        className="mt-4 h-auto min-h-11 max-w-full whitespace-normal aria-disabled:opacity-70"
      >
        <Plug aria-hidden />
        Check connection
      </Button>
      <div role="status" className={check.status === "idle" ? "sr-only" : "mt-4 border-t pt-4"}>
        {checking && <p className="text-sm text-[var(--ink-2)]">Checking connection…</p>}
        {check.status === "connected" && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="min-w-0 text-sm"
          >
            <p className="flex items-center gap-2 font-semibold text-[var(--accent)]"><CheckCircle2 className="size-4" aria-hidden />Connected</p>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-[var(--ink-2)]">Server</dt>
              <dd className="break-all font-medium">{check.result.serverName}</dd>
              <dt className="text-[var(--ink-2)]">Protocol version</dt>
              <dd className="break-all font-mono">{check.result.protocolVersion}</dd>
            </dl>
            {check.result.tools.length > 0 ? (
              <>
                <p className="mt-3 font-medium">Available tools</p>
                <ul className="mt-1 space-y-1">
                  {check.result.tools.map((tool, index) => <li key={index} className="break-all font-mono text-xs">{tool}</li>)}
                </ul>
              </>
            ) : <p className="mt-3">The server returned no tools.</p>}
          </motion.div>
        )}
        {check.status === "error" && (
          <>
            <p className="text-sm font-semibold text-destructive">Connection check failed</p>
            <p className="mt-1 break-words text-sm text-[var(--ink-2)]">{check.message}</p>
            {check.network && (
              <p className="mt-2 text-sm text-[var(--ink-2)]">
                A network failure or a browser CORS restriction can cause this error. Run curl to check the endpoint directly, outside the browser.
              </p>
            )}
          </>
        )}
      </div>
      {check.status === "error" && check.network && (
        <div className="mt-3"><CodeBlock title="curl initialize" code={initializeCommand(endpoint)} /></div>
      )}
    </section>
  );
}
