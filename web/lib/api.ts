import { copyText } from "@/lib/format";
import { keyStorage, modelStorage, readSession } from "@/lib/session";

const apiBase = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");
export const forcedDemo = process.env.NEXT_PUBLIC_MOCK === "1";

export class ApiUnavailable extends Error {}
export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export function apiPath(id: string) {
  return `/api/submissions/${encodeURIComponent(id)}`;
}

export function safeMessage(value: string, key = readSession(keyStorage)) {
  return copyText(key ? value.replaceAll(key, "[redacted]") : value);
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? safeMessage(error.message) : "The request could not be completed.";
}

async function responseError(response: Response, key: string) {
  const body = await response.json().catch(() => null);
  const message = [body?.detail, body?.error, body?.message].find((value) => typeof value === "string");
  return new ApiError(
    message ? safeMessage(message, key) : `Assay API returned HTTP ${response.status}.`,
    response.status,
  );
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  if (forcedDemo) throw new ApiUnavailable("Demo mode is enabled.");

  const headers = new Headers(init.headers);
  const model = readSession(modelStorage).trim();
  const key = readSession(keyStorage).trim();
  if (model) headers.set("X-Assay-LLM-Model", model);
  if (key) headers.set("X-Assay-LLM-Key", key);

  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      ...init, headers, cache: "no-store", redirect: "error",
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiUnavailable("Could not reach the Assay API.");
  }

  if ([502, 503, 504].includes(response.status)) {
    throw new ApiUnavailable(`The Assay API is unavailable (HTTP ${response.status}).`);
  }
  if (!response.ok) throw await responseError(response, key);
  return response;
}

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  return response.json();
}

export function postJson<T>(path: string, body: object): Promise<T> {
  return apiJson<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export interface DataResult<T> { data: T; demo: boolean }

export async function withDemo<T>(live: () => Promise<T>, demo: () => T | Promise<T>): Promise<DataResult<T>> {
  try {
    return { data: await live(), demo: false };
  } catch (error) {
    if (!(error instanceof ApiUnavailable)) throw error;
    return { data: await demo(), demo: true };
  }
}
