"use client";

import { useEffect, useState } from "react";
import { apiFetch, apiPath, errorMessage, safeMessage } from "@/lib/api";
import { readSession, writeSession } from "@/lib/session";

type Connection = "connecting" | "live" | "reconnecting";
type SourceError = { id: string; message: string };
async function consume(
  response: Response,
  onEvent: (event: string, data: string, id: string | undefined) => void,
) {
  if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) {
    throw new Error("The API did not return an event stream.");
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let event = "message";
  let id: string | undefined;
  let data: string[] = [];

  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return;
      buffer += chunk.value;
      let end = /\r\n|\n|\r(?=[\s\S])/.exec(buffer);
      while (end) {
        const line = buffer.slice(0, end.index);
        buffer = buffer.slice(end.index + end[0].length);
        if (!line) {
          if (data.length) onEvent(event, data.join("\n"), id);
          event = "message";
          data = [];
        } else if (!line.startsWith(":")) {
          const colon = line.indexOf(":");
          const field = colon < 0 ? line : line.slice(0, colon);
          const value = colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
          if (field === "event") event = value;
          if (field === "data") data.push(value);
          if (field === "id" && !value.includes("\0")) id = value;
        }
        end = /\r\n|\n|\r(?=[\s\S])/.exec(buffer);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function sourceFailure(payload: string) {
  try {
    const value = JSON.parse(payload);
    const message = [value.error, value.reason, value.message, value.detail]
      .find((item) => typeof item === "string");
    return safeMessage(message ?? "A verification source returned an error.");
  } catch {
    return "A verification source returned an error.";
  }
}

export function useSubmissionEvents(id: string, enabled: boolean, refresh: () => Promise<unknown>) {
  const [connection, setConnection] = useState<Connection>("connecting");
  const [issue, setIssue] = useState<string | null>(null);
  const [sourceErrors, setSourceErrors] = useState<SourceError[]>([]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const cursorKey = `assay.sse.${id}`;
    let cursor = readSession(cursorKey);
    let retry = 1000;
    let revalidate: number | undefined;
    let reconnect: number | undefined;

    function scheduleRefresh() {
      if (revalidate !== undefined) return;
      revalidate = window.setTimeout(() => {
        revalidate = undefined;
        void refresh();
      }, 100);
    }

    async function connect() {
      try {
        const response = await apiFetch(`${apiPath(id)}/events`, {
          signal: controller.signal,
          headers: { Accept: "text/event-stream", ...(cursor ? { "Last-Event-ID": cursor } : {}) },
        });
        if (controller.signal.aborted) return;
        setConnection("live");
        setIssue(null);
        scheduleRefresh();
        await consume(response, (event, data, eventId) => {
          if (controller.signal.aborted) return;
          retry = 1000;
          if (eventId !== undefined && eventId !== cursor) {
            cursor = eventId;
            writeSession(cursorKey, cursor);
          }
          if (event === "source_error") {
            const message = sourceFailure(data);
            const key = eventId || message;
            setSourceErrors((previous) => previous.some((item) => item.id === key)
              ? previous : [...previous.slice(-4), { id: key, message }]);
          }
          scheduleRefresh();
        });
        if (!controller.signal.aborted) throw new Error("The live event stream closed.");
      } catch (error) {
        if (controller.signal.aborted) return;
        setConnection("reconnecting");
        setIssue(errorMessage(error));
        scheduleRefresh();
        reconnect = window.setTimeout(() => { void connect(); }, retry);
        retry = Math.min(retry * 2, 15000);
      }
    }

    void connect();
    return () => {
      controller.abort();
      window.clearTimeout(reconnect);
      window.clearTimeout(revalidate);
    };
  }, [enabled, id, refresh]);

  return { connection, issue, sourceErrors };
}
