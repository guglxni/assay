import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";
import { AgentsIntro } from "@/components/agents/agents-intro";
import { CodeBlock } from "@/components/agents/code-block";
import { ConnectionCheck } from "@/components/agents/connection-check";
import { hostedEndpoint, initializeCommand } from "@/components/agents/mcp";
import { ToolReference } from "@/components/agents/tool-reference";

export const metadata: Metadata = {
  title: "For agents",
  description: "Connect an MCP client to Assay and see the available underwriting tools.",
};

const clientConfig = JSON.stringify({
  mcpServers: {
    assay: {
      url: hostedEndpoint,
      headers: {
        "x-assay-llm-model": "<provider/model>",
        "x-assay-llm-key": "<your API key>",
      },
    },
  },
}, null, 2);

export default function AgentsPage() {
  return (
    <div className="mx-auto max-w-[72rem] min-w-0">
      <AgentsIntro />
      <div className="mt-8 grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] xl:gap-8">
        <section aria-labelledby="mcp-setup-title" className="min-w-0">
          <h2 id="mcp-setup-title" className="text-2xl font-medium tracking-tight">Set up your client</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">
            Use the hosted endpoint with Streamable HTTP.
          </p>
          <div className="mt-4">
            <CodeBlock title="Claude Code command" code={`claude mcp add --transport http assay ${hostedEndpoint}`} />
          </div>

          <details className="group/config mt-3 min-w-0 rounded-[var(--radius)] border bg-[var(--surface)]">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-4 font-medium transition-colors hover:bg-[var(--accent-soft)] focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
              JSON client config
              <ChevronDown className="size-4 shrink-0 transition-transform group-open/config:rotate-180 motion-reduce:transition-none" aria-hidden />
            </summary>
            <div className="grid min-w-0 gap-3 px-4 pb-4">
              <p className="text-sm leading-relaxed text-[var(--ink-2)]">
                In Cursor, add this to <code className="font-mono text-xs">mcp.json</code>. In Claude Desktop, add the URL as a custom connector and enter the two headers under Other options.
              </p>
              <p className="text-sm leading-relaxed text-[var(--ink-2)]">
                Replace the placeholders to use your own model and API key. If the server has a default model, you can omit the headers.
              </p>
              <CodeBlock title="MCP configuration" code={clientConfig} />
            </div>
          </details>
          <details className="group/curl mt-2 min-w-0 rounded-[var(--radius)] border bg-[var(--surface)]">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-4 font-medium transition-colors hover:bg-[var(--accent-soft)] focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
              Test with curl
              <ChevronDown className="size-4 shrink-0 transition-transform group-open/curl:rotate-180 motion-reduce:transition-none" aria-hidden />
            </summary>
            <div className="px-4 pb-4">
              <CodeBlock title="curl initialize" code={initializeCommand(hostedEndpoint)} />
            </div>
          </details>
        </section>
        <ConnectionCheck />
      </div>
      <ToolReference />
    </div>
  );
}
