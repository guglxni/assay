import type { Outcome, Source, Status } from "@/lib/types";

const numberFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 4 });
const dayFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});
const timeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeStyle: "short",
  hourCycle: "h23",
  timeZone: "Asia/Kolkata",
});

export const outcomeLabels: Record<Outcome, string> = { quote: "Quote", refer: "Refer", decline: "Decline" };
export const statusLabels: Record<Status, string> = {
  received: "Received", running: "Running", quoted: "Quoted", referred: "Referred", declined: "Declined", failed: "Failed",
};

const sources: Record<Source, string> = {
  crustdata: "Crustdata", crustdata_web: "Crustdata Web Search", searxng: "SearXNG", company_site: "Company website", gleif: "GLEIF",
};

export function money(amount: number | null | undefined) {
  return amount == null ? "Unavailable" : `Rs ${numberFormatter.format(amount)}`;
}

export function number(value: number) {
  return numberFormatter.format(value);
}

export function dateTime(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${dayFormatter.format(date)}, ${timeFormatter.format(date)}`;
}

export function copyText(value: string) {
  return value.replaceAll("\u2014", " – ").replace(/\bunknown\b/gi, "Could not verify");
}

export function label(value: string) {
  const text = copyText(value.replaceAll("_", " "));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function display(value: unknown): string {
  if (value == null) return "Could not verify";
  if (typeof value === "string") return copyText(value) || "Could not verify";
  if (typeof value === "number") return number(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.map(display).join(", ") : "None";
  if (typeof value === "object") return Object.entries(value).map(([key, item]) => `${label(key)}: ${display(item)}`).join(", ") || "None";
  return String(value);
}

export function sourceName(source: string | null | undefined) {
  return source ? sources[source as Source] ?? label(source) : "No source";
}

export function sourceLine(source: string | null | undefined, fetchedAt: string | null | undefined) {
  const date = dateTime(fetchedAt);
  return `${sourceName(source)}, ${date ? `fetched ${date}` : "no fetch time"}`;
}

export function shortFact(id: string) {
  return id.slice(id.lastIndexOf(":") + 1);
}

export function evidenceAnchor(id: string) {
  return `fact-${shortFact(id)}`;
}

export function safeLink(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {
    return null;
  }
  return null;
}

export function submissionPath(id: string) {
  return `/s/${encodeURIComponent(id)}`;
}
