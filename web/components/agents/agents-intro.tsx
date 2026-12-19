"use client";

import { useReducedMotion } from "motion/react";
import { BlurFade } from "@/components/ui/blur-fade";

export function AgentsIntro() {
  const reducedMotion = useReducedMotion();

  return (
    <BlurFade
      initial={false}
      animate={reducedMotion ? { opacity: 1, y: 0 } : { opacity: [0, 1], y: [16, 0] }}
      transition={{ duration: reducedMotion ? 0 : 0.65, ease: [0.16, 1, 0.3, 1] }}
    >
      <h1 className="max-w-[22ch] text-[clamp(2.4rem,5vw,4.25rem)] leading-[1.04] font-medium tracking-[-0.02em] text-balance">
        Connect an agent to Assay
      </h1>
      <p className="mt-4 max-w-[59ch] text-base leading-relaxed text-[var(--ink-2)] sm:text-lg">
        Use the Assay MCP server to verify company claims, read an illustrative quote, and export the signed audit record.
      </p>
    </BlurFade>
  );
}
