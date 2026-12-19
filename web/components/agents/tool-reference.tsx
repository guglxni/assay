import { ChevronDown } from "lucide-react";
import { CodeBlock } from "./code-block";

const claimText = { maxLength: 250, minLength: 1, pattern: "^[^\\x00-\\x1f\\x7f]+$", type: "string" };
const positiveCount = { exclusiveMinimum: 0, type: "integer" };
const nullable = { type: "null" };

const verifySchema = {
  properties: {
    company_name: { ...claimText, title: "Company Name" },
    domain: { anyOf: [claimText, nullable], default: null, title: "Domain" },
    headcount: { anyOf: [positiveCount, nullable], default: null, title: "Headcount" },
    offices: {
      anyOf: [positiveCount, { items: claimText, maxItems: 50, minItems: 1, type: "array" }, nullable],
      default: null,
      title: "Offices",
    },
    industry: { anyOf: [claimText, nullable], default: null, title: "Industry" },
  },
  required: ["company_name"],
  title: "verify_company_claimsArguments",
  type: "object",
};

function submissionSchema(name: string) {
  return {
    properties: { submission_id: { title: "Submission Id", type: "string" } },
    required: ["submission_id"],
    title: `${name}Arguments`,
    type: "object",
  };
}

const submissionId = "sub_01MA6YFK75NGBVF4SH7PJT8NQ2";
const examples = [
  {
    name: "verify_company_claims",
    description: "Submit claimed company details and read the resulting facts and evidence.",
    note: "If the run is still in progress, repeat the same call to read its status.",
    schema: verifySchema,
    args: { company_name: "Acme Freight", domain: "acmefreight.in", headcount: 120, offices: ["Pune", "Mumbai"], industry: "logistics" },
    response: {
      submission_id: submissionId,
      status: "quoted",
      facts: [{
        field: "headcount",
        claimed_value: "120",
        observed: "142",
        state: "verified",
        source: "crustdata",
        field_path: "headcount.total",
        fetched_at: "2026-12-19T10:45:12.071003Z",
      }],
    },
  },
  {
    name: "get_quote",
    description: "Read the current decision, illustrative INR premium and quote ID.",
    schema: submissionSchema("get_quote"),
    args: { submission_id: submissionId },
    response: {
      submission_id: submissionId,
      status: "quoted",
      decision: "quote",
      premium_inr_illustrative: 1047400,
      quote_id: "q_e6da16ba63a24513",
      errors: [],
    },
  },
  {
    name: "audit_export",
    description: "Read the signed record, public key and ledger hash chain.",
    schema: submissionSchema("audit_export"),
    args: { submission_id: submissionId },
    response: {
      submission_id: submissionId,
      chain_verify: { valid: true, entries: 9 },
      signature_verify: { valid: true },
      verified: true,
    },
  },
];

function json(value: object) {
  return JSON.stringify(value, null, 2);
}

export function ToolReference() {
  return (
    <section aria-labelledby="mcp-tools-title" className="mt-11 sm:mt-14">
      <h2 id="mcp-tools-title" className="text-3xl font-medium tracking-tight">Tools</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">
        These examples come from the MCP integration tests. To read a quote or audit record, use the submission ID from your own run.
      </p>
      <div className="mt-5 divide-y rounded-[var(--radius)] border bg-[var(--surface)]">
        {examples.map(({ name, description, note, schema, args, response }, index) => (
          <details key={name} open={index === 0} className="group/tool min-w-0">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-4 rounded-lg px-4 py-4 transition-colors hover:bg-[var(--accent-soft)] focus-visible:-outline-offset-2 sm:px-6 [&::-webkit-details-marker]:hidden">
              <span className="grid min-w-0 flex-1 gap-1 md:grid-cols-[16rem_minmax(0,1fr)] md:items-center md:gap-5">
                <code className="break-all font-mono text-sm font-semibold text-[var(--accent)]">{name}</code>
                <span className="text-sm text-[var(--ink-2)]">{description}</span>
              </span>
              <ChevronDown className="size-4 shrink-0 transition-transform group-open/tool:rotate-180 motion-reduce:transition-none" aria-hidden />
            </summary>
            <div className="grid min-w-0 gap-4 px-4 pb-5 sm:px-6">
              {note && <p className="text-sm text-[var(--ink-2)]">{note}</p>}
              <div className="grid min-w-0 gap-3 lg:grid-cols-2">
                <CodeBlock
                  title="Example call"
                  label={`${name} example call`}
                  code={json({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })}
                />
                <CodeBlock title="Example response excerpt" label={`${name} example response`} code={json(response)} />
              </div>
              <details>
                <summary className="min-h-11 w-fit cursor-pointer rounded-md py-2.5 text-sm font-medium text-[var(--accent)] hover:underline">
                  Input schema
                </summary>
                <CodeBlock title="JSON Schema" label={`${name} input schema`} code={json(schema)} />
              </details>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
