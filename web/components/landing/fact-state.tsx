import { ArrowLeftRight, Check, Clock3, GitFork, Minus } from "lucide-react";
import type { FactState } from "@/lib/types";
import styles from "./landing.module.css";

export const factStates = {
  verified: { label: "Verified", icon: Check, rule: "A strong source agrees within tolerance." },
  differs: { label: "Differs", icon: ArrowLeftRight, rule: "A strong source differs beyond tolerance." },
  unverifiable: { label: "Could not verify", icon: Minus, rule: "There is no strong enough evidence." },
  stale: { label: "Stale", icon: Clock3, rule: "All usable observations are outside the 90-day window." },
  conflicting: { label: "Conflicting", icon: GitFork, rule: "Two strong sources disagree beyond tolerance." },
} satisfies Record<FactState, { label: string; icon: typeof Check; rule: string }>;

export function StateChip({ state }: { state: FactState }) {
  const { label, icon: Icon } = factStates[state];
  return (
    <span className={styles.chip} data-state={state}>
      <Icon size={14} strokeWidth={2} aria-hidden="true" />
      {label}
    </span>
  );
}
