export const hostedEndpoint = "https://assay-api.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io/mcp";
export const configuredEndpoint =
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "") + "/mcp";

const accept = "application/json, text/event-stream";
const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "assay-connection-check", version: "1.0.0" },
  },
};

export function initializeCommand(endpoint: string) {
  const url = "'" + endpoint.replaceAll("'", "'\"'\"'") + "'";
  return [
    `curl -i ${url} \\`,
    "  -H 'Content-Type: application/json' \\",
    `  -H 'Accept: ${accept}' \\`,
    `  --data '${JSON.stringify(initialize)}'`,
  ].join("\n");
}

type RpcResponse<T> = {
  id?: number;
  result?: T;
  error?: { code: number; message: string };
};

type InitializeResult = {
  serverInfo: { name: string };
  protocolVersion: string;
};

type ToolList = {
  tools: { name: string }[];
  nextCursor?: string;
};

export class McpNetworkError extends Error {}

async function post(endpoint: string, headers: Headers, body: object, signal: AbortSignal) {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      credentials: "omit",
      cache: "no-store",
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    throw new McpNetworkError(error instanceof Error ? error.message : String(error));
  }
  if (!response.ok) {
    const detail = (await response.text()).trim();
    throw new Error(`HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}${detail ? `: ${detail}` : ""}`);
  }
  return response;
}

async function rpcResult<T>(response: Response, id: number) {
  // Assay's FastMCP endpoint uses JSON responses for the Streamable HTTP transport.
  const message: RpcResponse<T> = await response.json();
  if (message?.error) throw new Error(`MCP ${message.error.code}: ${message.error.message}`);
  if (message?.id !== id || message.result == null) throw new Error("The server returned an invalid MCP response.");
  return message.result;
}

export async function checkMcpConnection(endpoint: string, signal: AbortSignal) {
  const headers = new Headers({ "Content-Type": "application/json", Accept: accept });
  const response = await post(endpoint, headers, initialize, signal);
  const { serverInfo, protocolVersion } = await rpcResult<InitializeResult>(response, initialize.id);

  if (typeof serverInfo?.name !== "string" || typeof protocolVersion !== "string") {
    throw new Error("The initialize response is missing the server name or protocol version.");
  }

  const sessionId = response.headers.get("Mcp-Session-Id");
  if (sessionId) headers.set("Mcp-Session-Id", sessionId);
  headers.set("MCP-Protocol-Version", protocolVersion);

  await post(endpoint, headers, { jsonrpc: "2.0", method: "notifications/initialized" }, signal);

  const tools: string[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  let id = initialize.id + 1;
  do {
    const listing = await post(endpoint, headers, {
      jsonrpc: "2.0",
      id,
      method: "tools/list",
      params: cursor ? { cursor } : {},
    }, signal);
    const page: ToolList = await rpcResult<ToolList>(listing, id++);
    if (!Array.isArray(page.tools) || page.tools.some((tool) => typeof tool?.name !== "string")) {
      throw new Error("The tools/list response is missing valid tool names.");
    }
    tools.push(...page.tools.map((tool) => tool.name));
    cursor = page.nextCursor;
    if (cursor) {
      if (seenCursors.has(cursor)) throw new Error("The server repeated a tools/list cursor.");
      seenCursors.add(cursor);
    }
  } while (cursor);

  return { serverName: serverInfo.name, protocolVersion, tools };
}
