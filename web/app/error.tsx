"use client";

import { ErrorAlert } from "@/components/shared";

export default function RouteError({ error, reset }: { error: Error; reset: () => void }) {
  return <ErrorAlert error={error} title="Could not display this page" retry={reset} />;
}
